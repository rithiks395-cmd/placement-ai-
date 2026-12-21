import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Award, Camera, CheckCircle2, Download, Loader2, Mail, QrCode, Sparkles, AlertTriangle } from "lucide-react";
import DashboardLayout from "../layouts/DashboardLayout";
import QRCodeCard from "../components/common/QRCodeCard";
import { GlassStatCard, PageReveal } from "../animations/MotionPrimitives";
import { useAuth } from "../context/AuthContext";
import { api } from "../services/api";
import { sendSimpleReportRelayEmail } from "../services/emailRelay";
import { Link, useNavigate, useParams } from "../utils/router";

function buildEmbeddedMobilePath(detail, user) {
  try {
    const compact = {
      candidate_name: user?.full_name || "Candidate",
      candidate_email: user?.email || "",
      session: {
        role_title: detail?.session?.role_title || "Mock Interview",
        company_name: detail?.session?.company_name || "Placement Practice",
        technical_score: detail?.session?.technical_score || 0,
        relevance_score: detail?.session?.relevance_score || 0,
        completeness_score: detail?.session?.completeness_score || 0,
        communication_score: detail?.session?.communication_score || 0,
        problem_solving_score: detail?.session?.problem_solving_score || 0,
      },
      report: {
        overall_score: detail?.report?.overall_score || 0,
        readiness_verdict: detail?.report?.readiness_verdict || "Evaluated",
        executive_summary: detail?.report?.executive_summary || "",
        strengths: (detail?.report?.strengths || []).slice(0, 4),
        learning_recommendations: (detail?.report?.learning_recommendations || []).slice(0, 4),
      },
    };
    const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(compact))));
    return `/mobile-report?d=${encodeURIComponent(encoded)}`;
  } catch {
    return "";
  }
}

export default function InterviewReportPage() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const { user, systemStatus } = useAuth();
  const [reportsList, setReportsList] = useState([]);
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [qrData, setQrData] = useState(null);
  const [showQr, setShowQr] = useState(true);
  const [emailStatus, setEmailStatus] = useState(null);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState("");

  useEffect(() => {
    setLoading(true);
    if (sessionId === "demo") {
      try {
        const raw = sessionStorage.getItem("placement_ai_demo_report");
        setDetail(raw ? JSON.parse(raw) : null);
      } catch {
        setDetail(null);
      }
      setLoading(false);
      return;
    }
    if (sessionId) {
      api
        .get(`/reports/${sessionId}`)
        .then(setDetail)
        .finally(() => setLoading(false));
    } else {
      api
        .get("/reports")
        .then(async (list) => {
          setReportsList(list);
          if (list.length > 0) {
            const d = await api.get(`/reports/${list[0].session_id}`);
            setDetail(d);
          }
        })
        .finally(() => setLoading(false));
    }
  }, [sessionId]);

  const handleDownloadPdf = async () => {
    if (!detail?.session?.id) return;
    setDownloading(true);
    try {
      if (detail.is_demo || detail.session.id === "demo") {
        await api.downloadPostBlob(
          "/reports/demo-pdf",
          {
            session: detail.session,
            report: detail.report,
            turns: detail.turns || [],
            recipient_email: recipientEmail.trim(),
          },
          "placement-ai-report-demo.pdf"
        );
      } else {
        await api.downloadBlob(
          `/reports/${detail.session.id}/pdf`,
          `placement-ai-report-${detail.session.id.slice(0, 8)}.pdf`
        );
      }
    } finally {
      setDownloading(false);
    }
  };

  useEffect(() => {
    if (!detail?.session?.id) return;
    let cancelled = false;
    const storageKey = `placement_ai_delivery_${detail.session.id}`;
    try {
      const saved = sessionStorage.getItem(storageKey);
      if (saved) {
        setEmailStatus(JSON.parse(saved));
      }
    } catch {
      // ignore storage errors
    }

    const onDeliveryUpdated = (ev) => {
      if (ev?.detail?.storageKey === storageKey && ev?.detail?.delivery) {
        setEmailStatus(ev.detail.delivery);
      }
    };
    window.addEventListener("placement_ai_delivery_updated", onDeliveryUpdated);

    api
      .get("/reports/smtp/status")
      .then((s) => {
        if (cancelled) return;
        const target = s.recipient_email || user?.email || "";
        setRecipientEmail((prev) => prev || target);
        try {
          if (!sessionStorage.getItem(storageKey) && !s.configured) {
            setEmailStatus({
              status: "smtp_not_configured",
              recipient: target,
              detail:
                "SMTP_HOST is not set yet. Add Gmail App Password in Settings to auto-email PDF reports to " +
                (target || "your account") +
                ". Phone QR download is ready right below.",
            });
          }
        } catch {
          // ignore
        }
      })
      .catch(() => {});

    // Automatically generate Phone QR PDF link as soon as report opens (with static Netlify Drop fallback)
    if (detail.is_demo || detail.session.id === "demo") {
      api
        .post("/reports/demo-mobile-qr", {
          session: detail.session,
          report: detail.report,
          turns: detail.turns || [],
          mobile_base_url: window.location.origin,
          recipient_email: recipientEmail.trim(),
        })
        .then((res) => {
          if (!cancelled) setQrData(res);
        })
        .catch(() => {
          if (!cancelled) {
            const fallbackPath = buildEmbeddedMobilePath(detail, user);
            if (fallbackPath) {
              setQrData({ mobile_path: fallbackPath, recipient_email: user?.email || "" });
            }
          }
        });
    } else {
      api
        .get(`/reports/${detail.session.id}/mobile-qr`)
        .then((res) => {
          if (!cancelled) setQrData(res);
        })
        .catch(() => {
          if (!cancelled) {
            const fallbackPath = buildEmbeddedMobilePath(detail, user);
            if (fallbackPath) {
              setQrData({ mobile_path: fallbackPath, recipient_email: user?.email || "" });
            }
          }
        });
    }

    return () => {
      cancelled = true;
      window.removeEventListener("placement_ai_delivery_updated", onDeliveryUpdated);
    };
  }, [detail?.session?.id, detail?.is_demo, user?.email]);

  const handleTogglePhoneQr = async () => {
    if (!detail?.session?.id) return;
    if (showQr) {
      setShowQr(false);
      return;
    }
    try {
      const res =
        detail.is_demo || detail.session.id === "demo"
          ? await api.post("/reports/demo-mobile-qr", {
              session: detail.session,
              report: detail.report,
              turns: detail.turns || [],
              mobile_base_url: window.location.origin,
              recipient_email: recipientEmail.trim(),
            })
          : await api.get(`/reports/${detail.session.id}/mobile-qr`);
      setQrData(res);
      setShowQr(true);
    } catch {
      const fallbackPath = buildEmbeddedMobilePath(detail, user);
      if (fallbackPath) {
        setQrData({ mobile_path: fallbackPath, recipient_email: recipientEmail.trim() || user?.email || "" });
        setShowQr(true);
      }
    }
  };

  const handleSendEmail = async () => {
    if (!detail?.session?.id) return;
    setSendingEmail(true);
    const targetEmail = (recipientEmail || user?.email || "").trim();
    try {
      const res =
        detail.is_demo || detail.session.id === "demo"
          ? await api.post("/reports/demo-email", {
              session: detail.session,
              report: detail.report,
              turns: detail.turns || [],
              mobile_base_url: window.location.origin,
              recipient_email: targetEmail,
            })
          : await api.post(`/reports/${detail.session.id}/email`, {
              mobile_base_url: window.location.origin,
              recipient_email: targetEmail,
            });
      if (res.mobile_path) {
        setQrData((prev) => ({
          ...(prev || {}),
          mobile_path: res.mobile_path,
          token: res.token,
          recipient_email: targetEmail || prev?.recipient_email || user?.email,
        }));
      }
      if (res.email_delivery?.status === "sent") {
        setEmailStatus(res.email_delivery);
        try {
          sessionStorage.setItem(
            `placement_ai_delivery_${detail.session.id}`,
            JSON.stringify(res.email_delivery)
          );
        } catch {}
        return;
      }

      // If SMTP App Password is absent on backend, send formatted simple report via FormSubmit relay
      const lanPrefix =
        systemStatus?.lan_ip &&
        (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
          ? `${window.location.protocol}//${systemStatus.lan_ip}${window.location.port ? `:${window.location.port}` : ""}`
          : window.location.origin;
      const mobileLink = res.mobile_path || qrData?.mobile_path || buildEmbeddedMobilePath(detail, user);
      const relayResult = await sendSimpleReportRelayEmail({
        toEmail: res.email_delivery?.recipient || targetEmail,
        candidateName: user?.full_name || "Candidate",
        roleTitle: detail.session?.role_title,
        companyName: detail.session?.company_name,
        overallScore: detail.report?.overall_score,
        verdict: detail.report?.readiness_verdict,
        summary: detail.report?.executive_summary,
        strengths: detail.report?.strengths,
        improvements: detail.report?.learning_recommendations,
        mobileUrl: mobileLink ? `${lanPrefix}${mobileLink}` : "",
      });
      setEmailStatus(relayResult);
      try {
        sessionStorage.setItem(
          `placement_ai_delivery_${detail.session.id}`,
          JSON.stringify(relayResult)
        );
      } catch {}
    } catch (err) {
      const relayResult = await sendSimpleReportRelayEmail({
        toEmail: targetEmail,
        candidateName: user?.full_name || "Candidate",
        roleTitle: detail.session?.role_title,
        companyName: detail.session?.company_name,
        overallScore: detail.report?.overall_score,
        verdict: detail.report?.readiness_verdict,
        summary: detail.report?.executive_summary,
        strengths: detail.report?.strengths,
        improvements: detail.report?.learning_recommendations,
        mobileUrl: "",
      });
      setEmailStatus(
        relayResult.status === "failed" ? { status: "failed", detail: err.message } : relayResult
      );
    } finally {
      setSendingEmail(false);
    }
  };

  if (loading) {
    return (
      <DashboardLayout title="Performance & Report" subtitle="Loading interview analytics...">
        <div className="glass-card rounded-2xl p-10 text-center text-[#9CA3AF]">
          Loading evaluation report...
        </div>
      </DashboardLayout>
    );
  }

  if (!detail) {
    return (
      <DashboardLayout title="Performance Analytics" subtitle="No completed reports yet">
        <div className="glass-card rounded-3xl p-10 text-center space-y-4">
          <Award className="w-12 h-12 text-[#C8FF32] mx-auto" />
          <h2 className="text-xl font-bold text-white">Complete Your First AI Interview</h2>
          <p className="text-sm text-[#9CA3AF] max-w-md mx-auto">
            Once you finish an interview session, your weighted 5-axis rubric scores, radar graphs,
            improved sample answers, and downloadable PDF report appear here.
          </p>
          <Link to="/interview/setup" className="btn-primary">
            Start AI Interview
          </Link>
        </div>
      </DashboardLayout>
    );
  }

  const { session, report, turns } = detail;
  const visualMetrics = detail.visual_metrics || session?.visual_metrics || {};

  const radarData = [
    { metric: "Technical (35%)", score: Math.round(session.technical_score || 0) },
    { metric: "Relevance (25%)", score: Math.round(session.relevance_score || 0) },
    { metric: "Completeness (20%)", score: Math.round(session.completeness_score || 0) },
    { metric: "Clarity (10%)", score: Math.round(session.communication_score || 0) },
    { metric: "Problem-Solving (10%)", score: Math.round(session.problem_solving_score || 0) },
  ];

  const turnChartData = (turns || [])
    .filter((t) => t.weighted_score !== null)
    .map((t) => ({
      name: `Q${t.turn_number}`,
      score: Math.round(t.weighted_score || 0),
    }));

  return (
    <DashboardLayout
      title="Interview Performance Report"
      subtitle={`${session.role_title}${session.company_name ? ` · ${session.company_name}` : ""} · Verdict: ${report.readiness_verdict}`}
    >
      <PageReveal className="space-y-6">
        {detail.is_demo && (
          <div className="rounded-2xl border border-amber-600/35 bg-amber-500/15 px-5 py-3.5 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>OFFLINE SIMULATION PREVIEW:</strong>{" "}
              {systemStatus?.ai_engine?.configured ? (
                <>
                  Your live <code className="text-[#C8FF32]">{systemStatus.ai_engine.provider}</code> AI engine (
                  <code className="text-[#C8FF32]">{systemStatus.ai_engine.model}</code>) is active. Use{" "}
                  <strong>Start AI Interview &rarr; Enter Live Gemini AI Interview</strong> for dynamic AI evaluation.
                </>
              ) : (
                <>
                  Connect a live LLM key (<code className="text-[#C8FF32]">GEMINI_API_KEY</code> or{" "}
                  <code className="text-[#C8FF32]">OPENAI_API_KEY</code>) in Settings for live AI evaluation.
                </>
              )}
            </span>
          </div>
        )}
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-5 py-3 text-xs text-[#9CA3AF]">
          <strong className="text-white">Rubric Transparency:</strong> Scores use an initial configurable rubric (35% Technical Accuracy, 25% Relevance, 20% Completeness, 10% Clarity, 10% Problem-Solving) intended as structured AI coaching feedback rather than a standardized psychometric test, and are distinct from objective coding test-case results.
        </div>
        {/* Selector & PDF Export Bar */}
        <div className="glass-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 border border-[#C8FF32]/25">
          <div className="flex flex-wrap items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#D8FF4E] via-[#C8FF32] to-[#9D8CFF] border border-[#090B0E] flex flex-col items-center justify-center shadow-glow">
              <span className="text-xl font-extrabold text-[#090B0E]">
                {Math.round(report.overall_score)}
              </span>
              <span className="text-[10px] font-bold text-[#090B0E]/80">/ 100</span>
            </div>
            <div>
              <span className="text-xs font-semibold px-3 py-1 rounded-full bg-[#C8FF32] text-[#090B0E] font-bold border border-[#C8FF32]/30">
                {report.readiness_verdict}
              </span>
              <p className="text-sm text-[#9CA3AF] mt-1.5 max-w-2xl">{report.executive_summary}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {reportsList.length > 1 && (
              <select
                value={session.id}
                onChange={(e) => navigate(`/reports/${e.target.value}`)}
                className="input-field text-xs py-2"
              >
                {reportsList.map((r) => (
                  <option key={r.session_id} value={r.session_id}>
                    {r.role_title} ({Math.round(r.overall_score)}%)
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={downloading}
              className="btn-primary text-xs sm:text-sm min-h-[44px]"
            >
              <Download className="w-4 h-4" />
              {downloading ? "Generating PDF..." : "Export PDF Report"}
            </button>
            <button
              type="button"
              onClick={handleTogglePhoneQr}
              className="btn-secondary text-xs sm:text-sm min-h-[44px] border-[#9D8CFF]/45 text-[#B9ADFF]"
            >
              <QrCode className="w-4 h-4 text-[#9D8CFF]" />
              {showQr ? "Hide Phone QR" : "Phone QR PDF"}
            </button>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="email"
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                placeholder={user?.email || "student@college.edu"}
                aria-label="Report delivery email"
                className="input-field text-xs py-2.5 px-3 w-52 min-h-[44px]"
              />
              <button
                type="button"
                onClick={handleSendEmail}
                disabled={sendingEmail}
                className="btn-secondary text-xs sm:text-sm min-h-[44px]"
              >
                {sendingEmail ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#C8FF32]" />
                ) : (
                  <Mail className="w-4 h-4 text-[#82F7D8]" />
                )}
                Send Email
              </button>
            </div>
          </div>
        </div>

        {emailStatus && (
          <div
            className={`rounded-2xl border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2 ${
              emailStatus.status === "sent"
                ? "bg-[#82F7D8]/12 border-[#82F7D8]/40 text-[#82F7D8]"
                : emailStatus.status === "activation_required"
                ? "bg-[#C8FF32]/12 border-[#C8FF32]/45 text-[#C8FF32]"
                : emailStatus.status === "failed"
                ? "bg-[#FDA4AF]/12 border-[#FDA4AF]/40 text-[#FDA4AF]"
                : "bg-[#9D8CFF]/12 border-[#9D8CFF]/40 text-[#D5DAE3]"
            }`}
          >
            <span className="flex items-center gap-2">
              <Mail className="w-4 h-4 shrink-0" />
              <span>{emailStatus.detail}</span>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {emailStatus.status === "smtp_not_configured" && (
                <>
                  <Link
                    to="/settings"
                    className="px-3 py-1 rounded-full bg-[#C8FF32] text-[#090B0E] font-bold hover:brightness-105"
                  >
                    Enable Auto-Email in Settings
                  </Link>
                  <a
                    href={`mailto:${encodeURIComponent(emailStatus.recipient || user?.email || "")}?subject=${encodeURIComponent(
                      `PLACEMENT AI Report (${Math.round(report?.overall_score || 0)}/100) — ${session?.role_title || "Interview"}`
                    )}&body=${encodeURIComponent(
                      `Candidate: ${user?.full_name || "Student"}\nOverall Score: ${Math.round(report?.overall_score || 0)}/100\nVerdict: ${report?.readiness_verdict || ""}\n\nSummary:\n${report?.executive_summary || ""}`
                    )}`}
                    className="px-3 py-1 rounded-full bg-white/10 text-white hover:bg-white/20 font-semibold"
                  >
                    Open Mail App
                  </a>
                </>
              )}
              {emailStatus.recipient && (
                <span className="font-mono text-[11px] text-white">{emailStatus.recipient}</span>
              )}
            </div>
          </div>
        )}

        {showQr && qrData?.mobile_path && (
          <QRCodeCard
            relativePath={qrData.mobile_path}
            title="Scan to Open & Download Report PDF on Your Phone"
            subtitle={`Prepared for ${qrData.recipient_email || user?.email || "candidate"} — opens cleanly on mobile without extra sign-in.`}
            accentLabel="Mobile PDF"
          />
        )}

        {/* 5 Rubric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
          <GlassStatCard label="Technical Accuracy" value={Math.round(session.technical_score || 0)} suffix="%" sublabel="Weight: 35%" accent="blue" />
          <GlassStatCard label="Relevance" value={Math.round(session.relevance_score || 0)} suffix="%" sublabel="Weight: 25%" accent="cyan" />
          <GlassStatCard label="Completeness" value={Math.round(session.completeness_score || 0)} suffix="%" sublabel="Weight: 20%" accent="purple" />
          <GlassStatCard label="Communication" value={Math.round(session.communication_score || 0)} suffix="%" sublabel="Weight: 10%" accent="cyan" />
          <GlassStatCard label="Problem-Solving" value={Math.round(session.problem_solving_score || 0)} suffix="%" sublabel="Weight: 10%" accent="blue" />
        </div>

        {/* Radar & Turn Score Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 glass-card rounded-2xl p-6">
            <h3 className="text-base font-bold text-white mb-2">5-Axis Competency Radar</h3>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={radarData} outerRadius="66%" margin={{ top: 10, right: 32, bottom: 10, left: 32 }}>
                  <PolarGrid stroke="rgba(255,255,255,0.14)" />
                  <PolarAngleAxis dataKey="metric" stroke="#B4BCC9" tick={{ fontSize: 10 }} />
                  <PolarRadiusAxis domain={[0, 100]} stroke="rgba(255,255,255,0.22)" fontSize={10} />
                  <Radar
                    name="Score"
                    dataKey="score"
                    stroke="#C8FF32"
                    fill="#C8FF32"
                    fillOpacity={0.35}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "#11141A",
                      color: "#FFFFFF",
                      border: "1px solid rgba(200,255,50,0.45)",
                      borderRadius: "12px",
                    }}
                  />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-6 glass-card rounded-2xl p-6">
            <h3 className="text-base font-bold text-white mb-2">Question-by-Question Scores</h3>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={turnChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.07)" />
                  <XAxis dataKey="name" stroke="#9CA3AF" fontSize={12} />
                  <YAxis domain={[0, 100]} stroke="#9CA3AF" fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      background: "#11141A",
                      color: "#FFFFFF",
                      border: "1px solid rgba(200,255,50,0.45)",
                      borderRadius: "12px",
                    }}
                  />
                  <Bar dataKey="score" fill="#9D8CFF" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Visual Body Language & Camera Presence Analysis */}
        <div className="glass-card rounded-2xl p-6 border border-[#C8FF32]/25 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Camera className="w-4 h-4 text-[#C8FF32]" />
                Visual Body Language &amp; Video Presence Analysis
              </h3>
              <p className="text-xs text-[#9CA3AF] mt-0.5">
                {visualMetrics.privacy_note ||
                  "Processed locally in browser memory via frame posture & lighting analysis; no camera video was uploaded."}
              </p>
            </div>
            {visualMetrics.camera_enabled && (visualMetrics.samples_analyzed || 0) > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-3 py-1 rounded-full bg-[#C8FF32]/15 border border-[#C8FF32]/35 text-xs font-bold text-[#C8FF32]">
                  Visual Score: {Math.round(visualMetrics.overall_visual_score || 0)}/100 ({visualMetrics.duration_tracked_seconds ? `${visualMetrics.duration_tracked_seconds}s · ` : ""}{visualMetrics.samples_analyzed} samples)
                </span>
                <span className="px-3 py-1 rounded-full bg-white/[0.05] border border-white/10 text-[11px] font-mono text-[#82F7D8]">
                  Eye Calibrated: {visualMetrics.eye_calibrated ? "Yes" : "No"}
                </span>
              </div>
            )}
          </div>

          {visualMetrics.camera_enabled && (visualMetrics.samples_analyzed || 0) > 0 ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
                {[
                  ["Head Posture (25%)", visualMetrics.posture_stability],
                  ["Framing (20%)", visualMetrics.framing_presence],
                  ["Eye Line (35%)", visualMetrics.eye_camera_alignment],
                  ["Lighting (20%)", visualMetrics.lighting_clarity],
                  ["Face Visible", visualMetrics.face_detected_ratio],
                ].map(([label, val]) => (
                  <div key={label} className="rounded-xl bg-white/[0.04] border border-white/10 p-3.5">
                    <p className="text-[11px] text-[#9CA3AF]">{label}</p>
                    <p className="text-lg font-bold text-white mt-0.5">{Math.round(val || 0)}%</p>
                    <div className="h-1.5 rounded-full bg-white/[0.08] mt-2 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#C8FF32] to-[#9D8CFF]"
                        style={{ width: `${Math.min(100, Math.round(val || 0))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/35 p-3.5 space-y-1">
                  <p className="font-semibold text-emerald-300">Visual Presence Strengths</p>
                  {(visualMetrics.strengths || []).map((s, idx) => (
                    <p key={idx} className="text-white">• {s}</p>
                  ))}
                </div>
                <div className="rounded-xl bg-amber-500/15 border border-amber-400/35 p-3.5 space-y-1">
                  <p className="font-semibold text-amber-300">Camera &amp; Posture Coaching</p>
                  {(visualMetrics.improvements || []).map((s, idx) => (
                    <p key={idx} className="text-white">• {s}</p>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-white/[0.04] border border-white/10 p-4 text-xs text-[#9CA3AF]">
              Webcam was disabled during this session. Turn on <strong className="text-white">Camera</strong> inside the Live Interview Studio to include Posture Stability, Framing, Lighting Clarity, and Eye-Line Alignment inside your interview report &amp; PDF export.
            </div>
          )}
        </div>

        {/* Strengths, Weaknesses, Gaps & Recommendations */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            ["Strengths", report.strengths, "text-emerald-300", CheckCircle2],
            ["Weaknesses", report.weaknesses, "text-rose-300", AlertTriangle],
            ["Skill Gaps", report.skill_gaps, "text-amber-300", Sparkles],
            ["Next Learning Steps", report.learning_recommendations, "text-[#C8FF32]", Award],
          ].map(([title, items, color, Icon]) => (
            <div key={title} className="glass-card rounded-2xl p-5 space-y-2.5">
              <h4 className={`text-sm font-bold flex items-center gap-2 ${color}`}>
                <Icon className="w-4 h-4" />
                {title}
              </h4>
              <ul className="space-y-1.5 text-xs text-[#9CA3AF]">
                {(items || []).map((it, i) => (
                  <li key={i} className="leading-relaxed">
                    • {it}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Per-Question Detailed Coaching Audit */}
        <div className="space-y-4">
          <h3 className="text-lg font-bold text-white">Detailed Answer & Coaching Breakdown</h3>
          {(turns || []).map((t) => (
            <div key={t.id} className="glass-card rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-mono px-2.5 py-1 rounded-full bg-[#C8FF32] text-[#090B0E] font-bold">
                  Q{t.turn_number} · {t.question_type} · {t.difficulty_level}
                </span>
                <span className="text-base font-bold text-white">
                  Score: {Math.round(t.weighted_score || 0)}/100
                </span>
              </div>

              <p className="text-base font-semibold text-white">{t.question_text}</p>

              <div className="rounded-xl bg-white/[0.04] border border-white/10 p-4">
                <p className="text-[11px] uppercase tracking-wider text-[#9CA3AF] mb-1">
                  Your Answer
                </p>
                <p className="text-sm text-white">{t.answer_text || "(Skipped)"}</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/35 p-3">
                  <p className="font-semibold text-emerald-300 mb-1">Correct Concepts</p>
                  <p className="text-white">{(t.correct_concepts || []).join(", ") || "—"}</p>
                </div>
                <div className="rounded-xl bg-amber-500/15 border border-amber-400/35 p-3">
                  <p className="font-semibold text-amber-300 mb-1">Missing Concepts</p>
                  <p className="text-white">{(t.missing_concepts || []).join(", ") || "None"}</p>
                </div>
                <div className="rounded-xl bg-rose-500/15 border border-rose-400/35 p-3">
                  <p className="font-semibold text-rose-300 mb-1">Inaccuracies</p>
                  <p className="text-white">{(t.incorrect_info || []).join(", ") || "None detected"}</p>
                </div>
              </div>

              <div className="rounded-xl bg-[#C8FF32]/10 border border-[#C8FF32]/25 p-4 space-y-2 text-xs sm:text-sm">
                <p className="font-semibold text-[#C8FF32]">Improved Model Answer</p>
                <p className="text-white leading-relaxed">{t.improved_sample_answer}</p>
                <p className="text-[#9CA3AF] pt-1">
                  <strong className="text-white">Coach Note:</strong> {t.explanation}{" "}
                  {t.suggested_next_topic && (
                    <span className="text-[#C8FF32]">· Next topic: {t.suggested_next_topic}</span>
                  )}
                </p>
              </div>
            </div>
          ))}
        </div>
      </PageReveal>
    </DashboardLayout>
  );
}
