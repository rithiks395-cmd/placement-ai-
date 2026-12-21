import { randomUUID } from "node:crypto";
import { getStore } from "@netlify/blobs";

const STORE_NAME = "placement-mobile-resumes";
const MAX_SIZE_BYTES = 5 * 1024 * 1024;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function extractReadableText(buffer, filename) {
  const raw = new TextDecoder("latin1").decode(buffer);
  const chunks = raw.match(/[A-Za-z0-9][A-Za-z0-9 ,.;:+#/@()_-]{5,}/g) || [];
  const filtered = chunks.filter(
    (s) => !/^(obj|endobj|stream|endstream|xref|trailer|Content_Types|rels|word\/)/i.test(s)
  );
  const text = filtered.slice(0, 120).join(" ").slice(0, 2400);
  const commonSkills = [
    "Python",
    "Java",
    "JavaScript",
    "TypeScript",
    "React",
    "Node",
    "FastAPI",
    "SQL",
    "PostgreSQL",
    "MongoDB",
    "Docker",
    "AWS",
    "HTML",
    "CSS",
    "Tailwind",
    "Git",
    "IoT",
  ];
  const lower = text.toLowerCase();
  const detectedSkills = commonSkills.filter((skill) => lower.includes(skill.toLowerCase()));
  return {
    name: filename.replace(/\.(pdf|docx)$/i, "").replace(/[_-]+/g, " "),
    skills: detectedSkills.length ? detectedSkills : ["Uploaded via Mobile QR"],
    raw_preview: text,
  };
}

export default async (req) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "");

  try {
    const store = getStore(STORE_NAME);

    if (req.method === "POST" && path === "/api/resumes/mobile-token") {
      const token = `nf_${randomUUID().replace(/-/g, "")}`;
      let body = {};
      try {
        body = await req.json();
      } catch {
        // Optional payload
      }
      await store.setJSON(`tok_${token}`, {
        created_at: new Date().toISOString(),
        expires_at: Date.now() + 60 * 60 * 1000,
        student_name: body.student_name || "Placement Candidate",
        email: body.email || "candidate@placementai.dev",
        uploaded: null,
      });
      return json({
        token,
        upload_path: `/mobile-upload?token=${token}`,
        expires_minutes: 60,
        netlify_serverless: true,
      });
    }

    const sessionMatch = path.match(/^\/api\/resumes\/mobile-session\/([^/]+)$/);
    if (req.method === "GET" && sessionMatch) {
      const token = decodeURIComponent(sessionMatch[1]);
      const record = await store.get(`tok_${token}`, { type: "json" });
      if (!record || Date.now() > record.expires_at) {
        return json({ detail: "QR upload link expired or invalid. Generate a new QR code." }, 401);
      }
      return json({
        valid: true,
        student_name: record.student_name,
        email: record.email,
        max_size_mb: 5,
        netlify_serverless: true,
      });
    }

    const uploadMatch = path.match(/^\/api\/resumes\/mobile-upload\/([^/]+)$/);
    if (req.method === "POST" && uploadMatch) {
      const token = decodeURIComponent(uploadMatch[1]);
      const record = await store.get(`tok_${token}`, { type: "json" });
      if (!record || Date.now() > record.expires_at) {
        return json({ detail: "QR upload link expired or invalid." }, 401);
      }
      const formData = await req.formData();
      const file = formData.get("file");
      if (!file || typeof file.arrayBuffer !== "function") {
        return json({ detail: "No resume file received." }, 400);
      }
      const filename = String(file.name || "resume.pdf");
      const ext = filename.split(".").pop()?.toLowerCase();
      if (!["pdf", "docx"].includes(ext || "")) {
        return json({ detail: "Only PDF and DOCX files are supported." }, 400);
      }
      const arr = await file.arrayBuffer();
      if (arr.byteLength > MAX_SIZE_BYTES) {
        return json({ detail: "File exceeds 5 MB limit." }, 400);
      }

      const extracted = extractReadableText(arr, filename);
      const resumeObj = {
        id: `mob_${randomUUID().slice(0, 12)}`,
        filename,
        file_type: ext,
        extracted_data: extracted,
        created_at: new Date().toISOString(),
        source: "netlify_mobile_qr",
      };
      await store.setJSON(`tok_${token}`, {
        ...record,
        uploaded: resumeObj,
      });
      return json(resumeObj, 201);
    }

    const inboxMatch = path.match(/^\/api\/resumes\/mobile-inbox\/([^/]+)$/);
    if (req.method === "GET" && inboxMatch) {
      const token = decodeURIComponent(inboxMatch[1]);
      const record = await store.get(`tok_${token}`, { type: "json" });
      if (!record) return json({ resume: null, netlify_serverless: true });
      return json({ resume: record.uploaded || null, netlify_serverless: true });
    }

    return json({ detail: "Endpoint not handled by mobile transfer function." }, 404);
  } catch (err) {
    return json(
      { detail: err?.message || "Netlify mobile QR service error." },
      500
    );
  }
};

export const config = {
  path: [
    "/api/resumes/mobile-token",
    "/api/resumes/mobile-session/:token",
    "/api/resumes/mobile-upload/:token",
    "/api/resumes/mobile-inbox/:token",
  ],
};
