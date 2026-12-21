import { useEffect, useState } from "react";
import { CheckCircle2, FileText, Loader2, ShieldCheck, Smartphone, UploadCloud } from "lucide-react";
import BrandLogo from "../components/ui/BrandLogo";

const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const API_BASE = RAW_API_BASE || "/api";

export default function MobileResumeUploadPage() {
  const [token, setToken] = useState("");
  const [sessionInfo, setSessionInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadedResume, setUploadedResume] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tok = params.get("token") || "";
    setToken(tok);
    if (!tok) {
      setError("Missing QR upload token. Scan a fresh QR code from your computer.");
      setLoading(false);
      return;
    }

    fetch(`${API_BASE}/resumes/mobile-session/${encodeURIComponent(tok)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data?.detail || "Invalid or expired QR session.");
        setSessionInfo(data);
      })
      .catch((err) => setError(err.message || "Could not verify QR upload session."))
      .finally(() => setLoading(false));
  }, []);

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !token) return;
    setError("");
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`${API_BASE}/resumes/mobile-upload/${encodeURIComponent(token)}`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.detail || "Mobile upload failed.");
      }
      setUploadedResume(data);
    } catch (err) {
      setError(err.message || "Failed to upload resume from mobile.");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  return (
    <div className="min-h-screen bg-[#090B0E] text-white px-4 py-8 flex flex-col items-center justify-center">
      <div className="w-full max-w-md space-y-6">
        <div className="flex justify-center">
          <BrandLogo />
        </div>

        <div className="rounded-3xl border border-white/15 bg-[#11141A] p-6 space-y-5 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-[#C8FF32]/15 border border-[#C8FF32]/35 text-[#C8FF32]">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-extrabold text-white">
                Mobile Resume Upload
              </h1>
              <p className="text-xs text-[#B4BCC9]">
                Upload PDF or DOCX directly to your Placement AI session
              </p>
            </div>
          </div>

          {loading ? (
            <div className="py-10 text-center text-sm text-[#B4BCC9] flex flex-col items-center gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-[#C8FF32]" />
              Verifying QR token...
            </div>
          ) : error && !sessionInfo ? (
            <div className="rounded-2xl bg-[#FDA4AF]/15 border border-[#FDA4AF]/40 p-4 text-sm text-[#FDA4AF]">
              {error}
            </div>
          ) : (
            <>
              <div className="rounded-2xl bg-[#0D1016] border border-white/10 p-4 text-xs space-y-1">
                <p className="text-[#B4BCC9]">Linked Student Account</p>
                <p className="text-sm font-bold text-white">{sessionInfo?.student_name}</p>
                <p className="text-[#82F7D8] font-mono">{sessionInfo?.email}</p>
              </div>

              {error && (
                <div className="rounded-xl bg-[#FDA4AF]/15 border border-[#FDA4AF]/40 p-3 text-xs text-[#FDA4AF]">
                  {error}
                </div>
              )}

              {uploadedResume ? (
                <div className="rounded-2xl bg-[#82F7D8]/12 border border-[#82F7D8]/40 p-5 space-y-3">
                  <div className="flex items-center gap-2 text-[#82F7D8] font-bold text-sm">
                    <CheckCircle2 className="w-5 h-5" />
                    Resume Uploaded &amp; Synced!
                  </div>
                  <p className="text-xs text-[#D5DAE3]">
                    File <strong className="text-white">{uploadedResume.filename}</strong> is now
                    visible on your computer&apos;s Resume Analyser screen.
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(uploadedResume.extracted_data?.skills || []).slice(0, 6).map((s) => (
                      <span
                        key={s}
                        className="text-[11px] px-2 py-0.5 rounded-full bg-[#C8FF32]/15 text-[#C8FF32] border border-[#C8FF32]/30"
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                  <label className="btn-secondary w-full min-h-[44px] cursor-pointer text-xs">
                    Upload Another File
                    <input
                      type="file"
                      accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      className="hidden"
                      onChange={handleFileChange}
                    />
                  </label>
                </div>
              ) : (
                <label className="block rounded-2xl border-2 border-dashed border-[#C8FF32]/45 bg-[#0D1016] hover:bg-[#151A22] transition-colors p-6 text-center cursor-pointer space-y-3">
                  {uploading ? (
                    <Loader2 className="w-9 h-9 text-[#C8FF32] mx-auto animate-spin" />
                  ) : (
                    <UploadCloud className="w-9 h-9 text-[#C8FF32] mx-auto" />
                  )}
                  <div>
                    <p className="text-sm font-bold text-white">
                      {uploading ? "Uploading & extracting resume..." : "Tap to Select PDF or DOCX"}
                    </p>
                    <p className="text-xs text-[#B4BCC9] mt-1">
                      Max size {sessionInfo?.max_size_mb || 5} MB · Auto-syncs to desktop
                    </p>
                  </div>
                  <span className="btn-primary inline-flex min-h-[44px] text-xs px-5">
                    <FileText className="w-4 h-4" /> Choose Resume File
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    className="hidden"
                    disabled={uploading}
                    onChange={handleFileChange}
                  />
                </label>
              )}

              <div className="flex items-center gap-2 text-[11px] text-[#B4BCC9] pt-1">
                <ShieldCheck className="w-4 h-4 text-[#9D8CFF] shrink-0" />
                Signed one-hour upload token. Files are scanned for PDF/DOCX signatures.
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
