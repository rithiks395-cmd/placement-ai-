import { useEffect, useState } from "react";
import { Award, CheckCircle2, Download, Loader2, Sparkles } from "lucide-react";
import BrandLogo from "../components/ui/BrandLogo";

const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const API_BASE = RAW_API_BASE || "/api";

export default function MobileReportPage() {
  const [token, setToken] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tok = params.get("token") || "";
    const packed = params.get("d") || "";
    setToken(tok);

    if (packed) {
      try {
        const jsonStr = decodeURIComponent(escape(atob(packed)));
        const decoded = JSON.parse(jsonStr);
        setData(decoded);
        setLoading(false);
        return;
      } catch {
        setError("Invalid embedded mobile report link.");
        setLoading(false);
        return;
      }
    }

    if (!tok) {
      setError("Missing report link token. Scan the QR code on your report page again.");
      setLoading(false);
      return;
    }

    fetch(`${API_BASE}/reports/mobile-view/${encodeURIComponent(tok)}`)
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body?.detail || "Could not load report.");
        setData(body);
      })
      .catch((err) => setError(err.message || "Unable to open report on phone."))
      .finally(() => setLoading(false));
  }, []);

  const pdfDownloadUrl = token
    ? `${API_BASE}/reports/mobile-download/${encodeURIComponent(token)}/pdf`
    : "";

  return (
    <div className="min-h-screen bg-[#090B0E] text-white px-4 py-6 sm:py-10">
      <div className="max-w-lg mx-auto space-y-5">
        <div className="flex items-center justify-between">
          <BrandLogo />
          <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-[#9D8CFF]/15 text-[#B9ADFF] border border-[#9D8CFF]/35">
            Phone Report
          </span>
        </div>

        {loading ? (
          <div className="rounded-3xl border border-white/15 bg-[#11141A] p-8 text-center text-sm text-[#B4BCC9] space-y-2">
            <Loader2 className="w-6 h-6 animate-spin text-[#C8FF32] mx-auto" />
            <p>Loading your Placement AI report...</p>
          </div>
        ) : error || !data ? (
          <div className="rounded-3xl border border-[#FDA4AF]/40 bg-[#FDA4AF]/10 p-6 text-sm text-[#FDA4AF]">
            {error || "Report unavailable."}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-3xl border border-[#C8FF32]/30 bg-[#11141A] p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-[#B4BCC9]">{data.candidate_name}</p>
                  <h1 className="font-display text-xl font-extrabold text-white mt-0.5">
                    {data.session?.role_title}
                  </h1>
                  <p className="text-xs text-[#B9ADFF]">
                    {data.session?.company_name || "General Placement Track"}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-3xl font-extrabold text-[#C8FF32]">
                    {Math.round(data.report?.overall_score || 0)}
                    <span className="text-sm text-[#B4BCC9]">/100</span>
                  </p>
                  <p className="text-[11px] font-semibold text-[#82F7D8]">
                    {data.report?.readiness_verdict}
                  </p>
                </div>
              </div>

              {pdfDownloadUrl ? (
                <a
                  href={pdfDownloadUrl}
                  download
                  className="btn-primary w-full min-h-[48px] text-sm font-bold"
                >
                  <Download className="w-4 h-4" />
                  Download PDF Report on Phone
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="btn-primary w-full min-h-[48px] text-sm font-bold"
                >
                  <Download className="w-4 h-4" />
                  Print / Save PDF on Phone
                </button>
              )}

              <p className="text-xs text-[#D5DAE3] leading-relaxed">
                {data.report?.executive_summary}
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#11141A] p-5 space-y-3">
              <h2 className="text-xs font-mono uppercase tracking-wider text-[#B4BCC9] flex items-center gap-1.5">
                <Award className="w-4 h-4 text-[#C8FF32]" />
                Category Breakdown
              </h2>
              {[
                ["Technical (35%)", data.session?.technical_score],
                ["Relevance (25%)", data.session?.relevance_score],
                ["Completeness (20%)", data.session?.completeness_score],
                ["Clarity (10%)", data.session?.communication_score],
                ["Problem Solving (10%)", data.session?.problem_solving_score],
              ].map(([label, val]) => {
                const score = Math.round(val || 0);
                return (
                  <div key={label} className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[#D5DAE3]">{label}</span>
                      <span className="font-bold text-white">{score}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#C8FF32] to-[#9D8CFF]"
                        style={{ width: `${score}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#11141A] p-5 space-y-2.5">
              <h3 className="text-xs font-bold text-[#82F7D8] flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> Strengths
              </h3>
              <ul className="space-y-1 text-xs text-[#D5DAE3]">
                {(data.report?.strengths || []).map((item, i) => (
                  <li key={i}>• {item}</li>
                ))}
              </ul>
              <h3 className="text-xs font-bold text-[#B9ADFF] flex items-center gap-1.5 pt-2">
                <Sparkles className="w-4 h-4" /> Recommended Next Focus
              </h3>
              <ul className="space-y-1 text-xs text-[#D5DAE3]">
                {(data.report?.learning_recommendations || []).map((item, i) => (
                  <li key={i}>• {item}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
