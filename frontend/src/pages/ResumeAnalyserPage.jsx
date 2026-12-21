import { useEffect, useRef, useState } from "react";
import {
  Brain,
  Check,
  FileText,
  Loader2,
  Play,
  Plus,
  QrCode,
  Save,
  Sparkles,
  Trash2,
  UploadCloud,
} from "lucide-react";
import DashboardLayout from "../layouts/DashboardLayout";
import QRCodeCard from "../components/common/QRCodeCard";
import { PageReveal } from "../animations/MotionPrimitives";
import { useAuth } from "../context/AuthContext";
import { api } from "../services/api";
import { useNavigate } from "../utils/router";

export default function ResumeAnalyserPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [resumes, setResumes] = useState([]);
  const [selected, setSelected] = useState(null);
  const [editData, setEditData] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [qrOpen, setQrOpen] = useState(false);
  const [qrSession, setQrSession] = useState(null);
  const [qrLoading, setQrLoading] = useState(false);
  const countRef = useRef(0);
  const loadedOnceRef = useRef(false);

  const loadResumes = async () => {
    try {
      const list = await api.get("/resumes");
      if (loadedOnceRef.current && list.length > countRef.current && qrOpen) {
        setMsg("Resume uploaded from phone and synced automatically!");
      }
      loadedOnceRef.current = true;
      countRef.current = list.length;
      setResumes(list);
      if (list.length > 0 && !selected) {
        setSelected(list[0]);
        setEditData(list[0].extracted_data);
      }
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    loadResumes();
  }, []);

  useEffect(() => {
    if (!qrOpen) return undefined;
    const iv = setInterval(async () => {
      if (qrSession?.netlify_serverless && qrSession?.token) {
        try {
          const inbox = await api.get(`/resumes/mobile-inbox/${encodeURIComponent(qrSession.token)}`);
          if (inbox?.resume) {
            setResumes((prev) => {
              if (prev.some((r) => r.id === inbox.resume.id)) return prev;
              setMsg("Resume uploaded from phone via Netlify Blobs and synced!");
              setSelected(inbox.resume);
              setEditData(structuredClone(inbox.resume.extracted_data || {}));
              return [inbox.resume, ...prev];
            });
            return;
          }
        } catch {
          // continue polling cleanly
        }
      }
      loadResumes();
    }, 3500);
    return () => clearInterval(iv);
  }, [qrOpen, qrSession?.netlify_serverless, qrSession?.token]);

  const handleToggleQr = async () => {
    if (qrOpen) {
      setQrOpen(false);
      return;
    }
    setQrLoading(true);
    setError("");
    try {
      const data = await api.post("/resumes/mobile-token", {
        student_name: user?.full_name || "Placement Candidate",
        email: user?.email || "candidate@placementai.dev",
      });
      setQrSession(data);
      setQrOpen(true);
    } catch (err) {
      setError(
        err.message ||
          "Could not start Phone QR sync. On static Netlify Drag & Drop, deploy via GitHub/Netlify CLI (netlify.toml included) or open your local Wi-Fi URL."
      );
    } finally {
      setQrLoading(false);
    }
  };

  const selectResume = (r) => {
    setSelected(r);
    setEditData(structuredClone(r.extracted_data || {}));
    setMsg("");
    setError("");
  };

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    setMsg("");
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await api.upload("/resumes/upload", fd);
      setResumes((prev) => [res, ...prev]);
      selectResume(res);
      setMsg("Resume parsed and stored successfully.");
    } catch (err) {
      setError(err.message || "Failed to upload resume.");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleLoadSampleResume = async () => {
    setError("");
    setMsg("");
    setUploading(true);
    try {
      const res = await api.post("/resumes/sample-demo", {});
      setResumes((prev) => [res, ...prev]);
      selectResume(res);
      setMsg("Sample DOCX judge resume generated, parsed, and saved!");
    } catch (err) {
      setError(err.message || "Could not load sample resume.");
    } finally {
      setUploading(false);
    }
  };

  const handleSaveEdits = async () => {
    if (!selected || !editData) return;
    setSaving(true);
    setError("");
    setMsg("");
    try {
      const updated = await api.put(`/resumes/${selected.id}`, {
        extracted_data: editData,
      });
      setResumes((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setSelected(updated);
      setMsg("Edited resume fields saved.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleRunAI = async () => {
    if (!selected) return;
    setAnalyzing(true);
    setError("");
    setMsg("");
    try {
      const analyzed = await api.post(`/resumes/${selected.id}/analyze`, {});
      setResumes((prev) => prev.map((r) => (r.id === analyzed.id ? analyzed : r)));
      setSelected(analyzed);
      setEditData(analyzed.extracted_data);
      setMsg("AI Resume Intelligence completed.");
    } catch (err) {
      setError(err.message);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await api.delete(`/resumes/${id}`);
      const next = resumes.filter((r) => r.id !== id);
      setResumes(next);
      if (selected?.id === id) {
        if (next.length) selectResume(next[0]);
        else {
          setSelected(null);
          setEditData(null);
        }
      }
    } catch (err) {
      setError(err.message);
    }
  };

  const updateCommaList = (field, raw) => {
    setEditData((prev) => ({
      ...prev,
      [field]: raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    }));
  };

  const updateLineList = (field, raw) => {
    setEditData((prev) => ({
      ...prev,
      [field]: raw
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
    }));
  };

  const ai = selected?.ai_analysis || {};

  return (
    <DashboardLayout
      title="Resume Intelligence Engine"
      subtitle="Real PDF & DOCX extraction, editable career graph, and LLM-generated interview questions"
    >
      <PageReveal className="space-y-6">
        {error && (
          <div className="rounded-xl bg-rose-500/15 border border-rose-400/40 px-4 py-3 text-sm text-rose-300">
            {error}
          </div>
        )}
        {msg && (
          <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/40 px-4 py-3 text-sm text-emerald-300 flex items-center gap-2">
            <Check className="w-4 h-4" />
            {msg}
          </div>
        )}

        {/* Upload Dropzone + Saved Resumes */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 glass-card-hover rounded-2xl p-6 border-dashed border-2 border-[#C8FF32]/35 flex flex-col items-center justify-center text-center min-h-[200px] gap-3">
            <label className="cursor-pointer flex flex-col items-center">
              <input
                type="file"
                accept=".pdf,.docx"
                onChange={handleUpload}
                className="hidden"
                disabled={uploading}
              />
              <div className="w-14 h-14 rounded-2xl bg-[#C8FF32]/15 border border-[#C8FF32]/30 flex items-center justify-center text-[#C8FF32] mb-3">
                {uploading ? (
                  <Loader2 className="w-7 h-7 animate-spin" />
                ) : (
                  <UploadCloud className="w-7 h-7" />
                )}
              </div>
              <p className="text-base font-bold text-white">
                {uploading ? "Parsing PDF / DOCX..." : "Upload PDF or DOCX Resume"}
              </p>
              <p className="text-xs text-[#9CA3AF] mt-1 max-w-xs">
                Extracts name, education, skills, programming languages, projects, internships,
                certifications, and achievements securely.
              </p>
            </label>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleLoadSampleResume}
                disabled={uploading}
                className="btn-secondary text-xs px-3.5 py-2 border-[#C8FF32]/35 text-[#C8FF32]"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Load Sample Judge Resume (.docx)
              </button>
              <button
                type="button"
                onClick={handleToggleQr}
                disabled={qrLoading}
                className="btn-secondary text-xs px-3.5 py-2 border-[#9D8CFF]/45 text-[#B9ADFF] min-h-[44px]"
              >
                <QrCode className="w-3.5 h-3.5 text-[#9D8CFF]" />
                {qrLoading ? "Preparing QR..." : qrOpen ? "Hide Phone QR" : "Upload via Phone QR"}
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 glass-card rounded-2xl p-6">
            <h3 className="text-sm font-bold uppercase tracking-wider text-[#9CA3AF] mb-3">
              Your Uploaded Resumes ({resumes.length})
            </h3>
            {resumes.length === 0 ? (
              <p className="text-sm text-[#9CA3AF]">
                No resumes uploaded yet. Upload a PDF or DOCX resume to unlock personalized interview questions.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-44 overflow-y-auto pr-1">
                {resumes.map((r) => (
                  <div
                    key={r.id}
                    onClick={() => selectResume(r)}
                    className={`flex items-center justify-between p-3.5 rounded-xl border cursor-pointer transition-all ${
                      selected?.id === r.id
                        ? "bg-[#C8FF32]/15 border-[#C8FF32]/45"
                        : "bg-white/[0.04] border-white/10 hover:border-white/15"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <FileText className="w-5 h-5 text-[#C8FF32] shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">{r.filename}</p>
                        <p className="text-xs text-[#9CA3AF]">
                          {r.file_type.toUpperCase()} · {Math.round(r.file_size / 1024)} KB · AI:{" "}
                          <span className="text-[#C8FF32]">{r.ai_analysis?.ai_status || "parsed"}</span>
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        handleDelete(r.id);
                      }}
                      className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-rose-300 hover:bg-rose-500/15"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {qrOpen && qrSession?.upload_path && (
          <QRCodeCard
            relativePath={qrSession.upload_path}
            title="Scan QR Code to Upload Resume from Phone"
            subtitle="Open your phone camera, scan this code, and pick a PDF or DOCX. This page syncs automatically."
            accentLabel="QR Sync Active"
          />
        )}

        {selected && editData && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Editable Extracted Fields */}
            <div className="lg:col-span-6 glass-card rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-white">Editable Extracted Profile</h3>
                <button
                  type="button"
                  onClick={handleSaveEdits}
                  disabled={saving}
                  className="btn-secondary text-xs px-3.5 py-2"
                >
                  <Save className="w-3.5 h-3.5 text-[#C8FF32]" />
                  {saving ? "Saving..." : "Save Edits"}
                </button>
              </div>

              <div>
                <label className="text-xs text-[#9CA3AF] block mb-1">Candidate Name</label>
                <input
                  type="text"
                  value={editData.student_name || ""}
                  onChange={(e) => setEditData({ ...editData, student_name: e.target.value })}
                  className="input-field"
                />
              </div>

              <div>
                <label className="text-xs text-[#9CA3AF] block mb-1">
                  Programming Languages (comma-separated)
                </label>
                <input
                  type="text"
                  value={(editData.programming_languages || []).join(", ")}
                  onChange={(e) => updateCommaList("programming_languages", e.target.value)}
                  className="input-field"
                />
              </div>

              <div>
                <label className="text-xs text-[#9CA3AF] block mb-1">
                  Technical Skills & Frameworks (comma-separated)
                </label>
                <textarea
                  rows={2}
                  value={(editData.skills || []).join(", ")}
                  onChange={(e) => updateCommaList("skills", e.target.value)}
                  className="input-field"
                />
              </div>

              <div>
                <label className="text-xs text-[#9CA3AF] block mb-1">Education (one per line)</label>
                <textarea
                  rows={2}
                  value={(editData.education || []).join("\n")}
                  onChange={(e) => updateLineList("education", e.target.value)}
                  className="input-field"
                />
              </div>

              <div>
                <label className="text-xs text-[#9CA3AF] block mb-1">
                  Projects ({(editData.projects || []).length})
                </label>
                <div className="space-y-2">
                  {(editData.projects || []).map((proj, idx) => {
                    const text = typeof proj === "string" ? proj : `${proj.name}${proj.summary ? ` — ${proj.summary}` : ""}`;
                    return (
                      <input
                        key={idx}
                        type="text"
                        value={text}
                        onChange={(e) => {
                          const copy = [...(editData.projects || [])];
                          copy[idx] = { name: e.target.value, tech_stack: [], summary: "" };
                          setEditData({ ...editData, projects: copy });
                        }}
                        className="input-field text-xs"
                      />
                    );
                  })}
                  <button
                    type="button"
                    onClick={() =>
                      setEditData({
                        ...editData,
                        projects: [...(editData.projects || []), { name: "New Project", tech_stack: [], summary: "" }],
                      })
                    }
                    className="inline-flex items-center gap-1 text-xs text-[#C8FF32] hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Project
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-[#9CA3AF] block mb-1">Internships / Experience</label>
                  <textarea
                    rows={3}
                    value={[...(editData.internships || []), ...(editData.experience || [])].join("\n")}
                    onChange={(e) => updateLineList("internships", e.target.value)}
                    className="input-field text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#9CA3AF] block mb-1">
                    Certifications & Achievements
                  </label>
                  <textarea
                    rows={3}
                    value={[...(editData.certifications || []), ...(editData.achievements || [])].join("\n")}
                    onChange={(e) => updateLineList("certifications", e.target.value)}
                    className="input-field text-xs"
                  />
                </div>
              </div>
            </div>

            {/* AI Intelligence Output */}
            <div className="lg:col-span-6 glass-card rounded-2xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <Brain className="w-5 h-5 text-[#C8FF32]" />
                    AI Resume Intelligence
                  </h3>
                  <p className="text-xs text-[#9CA3AF]">
                    Status: <span className="text-[#C8FF32]">{ai.ai_status || "not_run"}</span>
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleRunAI}
                    disabled={analyzing}
                    className="btn-secondary text-xs"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#C8FF32]" />
                    {analyzing ? "Analyzing..." : "Run AI Analysis"}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`/interview/setup?resumeId=${selected.id}`)}
                    className="btn-primary text-xs"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Interview From Resume
                  </button>
                </div>
              </div>

              {ai.ai_status !== "completed" ? (
                <div className="rounded-xl bg-white/[0.04] border border-white/10 p-5 space-y-2">
                  <p className="text-sm font-medium text-white">
                    {ai.message || "Click 'Run AI Analysis' once an LLM key is configured."}
                  </p>
                  <p className="text-xs text-[#9CA3AF]">
                    Your real extracted skills ({(editData.skills || []).length}) and languages (
                    {(editData.programming_languages || []).length}) are already saved on the left.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between p-4 rounded-xl bg-[#C8FF32]/10 border border-[#C8FF32]/25">
                    <div>
                      <p className="text-xs text-[#9CA3AF]">ATS & Placement Readiness</p>
                      <p className="text-sm text-white mt-0.5">{ai.summary}</p>
                    </div>
                    <span className="text-2xl font-extrabold text-[#C8FF32] shrink-0 ml-4">
                      {Math.round(ai.ats_readiness_score || 0)}%
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-xl bg-white/[0.04] p-3.5 border border-white/10">
                      <p className="text-xs font-semibold text-[#C8FF32] mb-2">Recommended Roles</p>
                      <div className="flex flex-wrap gap-1.5">
                        {(ai.recommended_roles || []).map((r) => (
                          <span
                            key={r}
                            className="text-xs px-2.5 py-1 rounded-full bg-[#C8FF32]/15 text-white border border-[#C8FF32]/25"
                          >
                            {r}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="rounded-xl bg-white/[0.04] p-3.5 border border-white/10">
                      <p className="text-xs font-semibold text-amber-300 mb-2">Missing Skill Suggestions</p>
                      <div className="flex flex-wrap gap-1.5">
                        {(ai.missing_skills || []).map((s) => (
                          <span
                            key={s}
                            className="text-xs px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-200 border border-amber-600/30"
                          >
                            + {s}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {[
                    ["Project Deep-Dive Questions", ai.project_questions],
                    ["Technical Questions", ai.technical_questions],
                    ["Skill Verification Questions", ai.skill_questions],
                  ].map(([title, qList]) => (
                    <div key={title} className="rounded-xl bg-white/[0.04] p-4 border border-white/10">
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF] mb-2">
                        {title}
                      </p>
                      <ul className="space-y-1.5 text-xs sm:text-sm text-white list-disc list-inside">
                        {(qList || []).map((q, idx) => (
                          <li key={idx}>{q}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </PageReveal>
    </DashboardLayout>
  );
}
