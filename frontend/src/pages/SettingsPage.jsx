import { useEffect, useState } from "react";
import { Check, Download, KeyRound, Lock, Mail, Shield, Sliders, Volume2 } from "lucide-react";
import DashboardLayout from "../layouts/DashboardLayout";
import { PageReveal } from "../animations/MotionPrimitives";
import { useAuth } from "../context/AuthContext";
import { api, getSessionLlmConfig, setSessionLlmConfig } from "../services/api";

export default function SettingsPage() {
  const { user, setUser, refreshSystemStatus } = useAuth();
  const prefs = user?.preferences || {};
  const [voiceEnabled, setVoiceEnabled] = useState(prefs.voice_enabled ?? true);
  const [voiceLocale, setVoiceLocale] = useState(prefs.voice_locale ?? "en-IN");
  const [ttsRate, setTtsRate] = useState(prefs.tts_rate ?? 1.0);
  const [reducedMotion, setReducedMotion] = useState(prefs.reduced_motion ?? false);
  const [shareWithCell, setShareWithCell] = useState(prefs.share_with_placement_cell ?? false);

  const initLlm = getSessionLlmConfig();
  const [provider, setProvider] = useState(initLlm.provider || "gemini");
  const [model, setModel] = useState(initLlm.model || "gemini-flash-latest");
  const [apiKey, setApiKey] = useState(initLlm.apiKey || "");

  const [smtp, setSmtp] = useState({
    smtp_host: "",
    smtp_port: 587,
    smtp_user: "",
    smtp_password: "",
    smtp_use_tls: true,
    smtp_default_to: "",
    configured: false,
  });
  const [savingSmtp, setSavingSmtp] = useState(false);

  const [passwords, setPasswords] = useState({ current: "", next: "" });
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    api
      .get("/reports/smtp/status")
      .then((s) =>
        setSmtp((prev) => ({
          ...prev,
          smtp_host: s.smtp_host || (s.smtp_user ? "smtp.gmail.com" : ""),
          smtp_port: s.smtp_port || 587,
          smtp_user: s.smtp_user || "",
          smtp_use_tls: s.smtp_use_tls ?? true,
          smtp_default_to: s.smtp_default_to || "",
          has_password: Boolean(s.has_password),
          configured: Boolean(s.configured),
        }))
      )
      .catch(() => {});
  }, []);

  const handleSaveSmtp = async (e, sendTest = false) => {
    e?.preventDefault?.();
    setErr("");
    setMsg("");
    const effectiveHost =
      smtp.smtp_host.trim() || (smtp.smtp_user.includes("@") ? "smtp.gmail.com" : "");
    if (sendTest && effectiveHost && !smtp.smtp_password.trim() && !smtp.has_password) {
      setErr(
        "Gmail / Google Workspace SMTP requires a 16-character Google App Password (myaccount.google.com/apppasswords with 2-Step Verification enabled). Normal Gmail passwords are blocked by Google."
      );
      return;
    }
    setSavingSmtp(true);
    try {
      const res = await api.post("/reports/smtp/config", {
        ...smtp,
        smtp_host: effectiveHost,
        smtp_port: Number(smtp.smtp_port || 587),
        smtp_from: smtp.smtp_user,
        send_test_email: sendTest,
      });
      setSmtp((prev) => ({
        ...prev,
        smtp_host: effectiveHost,
        configured: Boolean(res.configured),
        has_password: prev.has_password || Boolean(smtp.smtp_password.trim()),
        smtp_password: "",
      }));
      if (res.test_delivery) {
        if (res.test_delivery.status === "sent") {
          setMsg(res.test_delivery.detail);
        } else {
          setErr(res.test_delivery.detail);
        }
      } else {
        setMsg("SMTP auto-email configuration saved.");
      }
    } catch (e2) {
      setErr(e2.message || "Failed to save SMTP configuration.");
    } finally {
      setSavingSmtp(false);
    }
  };

  const savePreferences = async () => {
    setErr("");
    setMsg("");
    try {
      const updated = await api.put("/auth/me", {
        preferences: {
          voice_enabled: voiceEnabled,
          voice_locale: voiceLocale,
          tts_rate: Number(ttsRate),
          reduced_motion: reducedMotion,
          share_with_placement_cell: shareWithCell,
        },
      });
      setUser(updated);
      setMsg("Preferences saved.");
    } catch (e) {
      setErr(e.message);
    }
  };

  const saveSessionKey = async (e) => {
    e.preventDefault();
    const trimmedKey = apiKey.trim();
    const effectiveProvider = trimmedKey.startsWith("AQ.") || trimmedKey.startsWith("AIza")
      ? "gemini"
      : provider;
    const effectiveModel = effectiveProvider === "gemini" && (!model || model.startsWith("gpt"))
      ? "gemini-flash-latest"
      : model;
    if (effectiveProvider !== provider) setProvider(effectiveProvider);
    if (effectiveModel !== model) setModel(effectiveModel);
    setSessionLlmConfig({ provider: effectiveProvider, model: effectiveModel, apiKey: trimmedKey });
    await refreshSystemStatus();
    setMsg("Session AI provider settings updated.");
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    try {
      await api.post("/auth/change-password", {
        current_password: passwords.current,
        new_password: passwords.next,
      });
      setPasswords({ current: "", next: "" });
      setMsg("Password updated securely.");
    } catch (e2) {
      setErr(e2.message);
    }
  };

  const handleExportData = async () => {
    const data = await api.get("/auth/export");
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "placement-ai-my-data.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <DashboardLayout title="Settings & Privacy" subtitle="Voice engine, accessibility, AI provider & account security">
      <PageReveal className="space-y-6 max-w-4xl">
        {msg && (
          <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/40 px-4 py-3 text-sm text-emerald-300 flex items-center gap-2">
            <Check className="w-4 h-4" />
            {msg}
          </div>
        )}
        {err && (
          <div className="rounded-xl bg-rose-500/15 border border-rose-400/40 px-4 py-3 text-sm text-rose-300">
            {err}
          </div>
        )}

        {/* Voice & Accessibility Preferences */}
        <div className="glass-card rounded-2xl p-6 space-y-4">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-[#C8FF32]" />
            Voice Synthesis & Accessibility
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
            <label className="flex items-center justify-between p-3 rounded-xl bg-white/[0.04] border border-white/10">
              <span>AI Interviewer Voice Output (TTS)</span>
              <input
                type="checkbox"
                checked={voiceEnabled}
                onChange={(e) => setVoiceEnabled(e.target.checked)}
                className="w-4 h-4 accent-[#C8FF32]"
              />
            </label>
            <label className="flex items-center justify-between p-3 rounded-xl bg-white/[0.04] border border-white/10">
              <span>Reduced Motion Preference</span>
              <input
                type="checkbox"
                checked={reducedMotion}
                onChange={(e) => setReducedMotion(e.target.checked)}
                className="w-4 h-4 accent-[#C8FF32]"
              />
            </label>
            <div>
              <select
                value={voiceLocale}
                onChange={(e) => setVoiceLocale(e.target.value)}
                className="input-field h-full text-xs"
              >
                <option value="en-IN">Indian English (en-IN)</option>
                <option value="en-US">US English (en-US)</option>
                <option value="en-GB">UK English (en-GB)</option>
              </select>
            </div>
          </div>
          <label className="flex items-center justify-between p-3.5 rounded-xl bg-[#C8FF32]/10 border border-[#C8FF32]/25 text-xs sm:text-sm">
            <div>
              <p className="font-semibold text-white">Authorize Placement Officer Access</p>
              <p className="text-[11px] text-[#9CA3AF]">
                Allow your college Placement Officer to view your individual interview scores and PDF reports (disabled by default for privacy).
              </p>
            </div>
            <input
              type="checkbox"
              checked={shareWithCell}
              onChange={(e) => setShareWithCell(e.target.checked)}
              className="w-4 h-4 accent-[#C8FF32] shrink-0 ml-3"
            />
          </label>
          <div className="max-w-md text-xs text-[#9CA3AF]">
            <div>
              <label className="block mb-1">AI Speech Speed ({ttsRate}x)</label>
              <input
                type="range"
                min="0.8"
                max="1.3"
                step="0.05"
                value={ttsRate}
                onChange={(e) => setTtsRate(e.target.value)}
                className="w-full accent-[#C8FF32]"
              />
            </div>
          </div>
          <button type="button" onClick={savePreferences} className="btn-primary text-xs">
            <Sliders className="w-4 h-4" /> Save Preferences
          </button>
        </div>

        {/* AI Provider Session Key */}
        <form onSubmit={saveSessionKey} className="glass-card rounded-2xl p-6 space-y-4">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#C8FF32]" />
            AI Provider Configuration (Session Override)
          </h3>
          <p className="text-xs text-[#9CA3AF]">
            Backend `.env` credentials take priority on the server. For local evaluation, you may supply a session key stored strictly in browser sessionStorage.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select value={provider} onChange={(e) => setProvider(e.target.value)} className="input-field">
              <option value="gemini">Google Gemini</option>
              <option value="openai">OpenAI</option>
              <option value="openai_compatible">OpenAI-Compatible</option>
            </select>
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="Model ID"
              className="input-field"
            />
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Session API Key"
              className="input-field"
            />
          </div>
          <button type="submit" className="btn-secondary text-xs">
            Apply Session AI Settings
          </button>
        </form>

        {/* Automatic Email Report Delivery (SMTP / Gmail App Password) */}
        <form onSubmit={(e) => handleSaveSmtp(e, true)} className="glass-card rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#82F7D8]" />
              Automatic Email Report Delivery (SMTP / Gmail)
            </h3>
            <button
              type="button"
              onClick={() =>
                setSmtp((prev) => ({
                  ...prev,
                  smtp_host: "smtp.gmail.com",
                  smtp_port: 587,
                  smtp_use_tls: true,
                }))
              }
              className="text-[11px] font-semibold px-3 py-1 rounded-full bg-[#C8FF32]/15 text-[#C8FF32] border border-[#C8FF32]/35 hover:bg-[#C8FF32] hover:text-[#090B0E] transition-colors"
            >
              Preset: Gmail (`smtp.gmail.com`)
            </button>
          </div>
          <p className="text-xs text-[#9CA3AF]">
            Reports automatically email a PDF summary to{" "}
            <strong className="text-white">{smtp.smtp_default_to || user?.email}</strong> right when an interview ends.{" "}
            Status:{" "}
            <span className={smtp.configured ? "text-[#82F7D8] font-semibold" : "text-[#FDA4AF] font-semibold"}>
              {smtp.configured ? "Configured & Active" : "Not Configured Yet"}
            </span>
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <input
              type="text"
              value={smtp.smtp_host}
              onChange={(e) => setSmtp({ ...smtp, smtp_host: e.target.value })}
              placeholder="SMTP Host (smtp.gmail.com)"
              className="input-field text-xs"
            />
            <input
              type="number"
              value={smtp.smtp_port}
              onChange={(e) => setSmtp({ ...smtp, smtp_port: e.target.value })}
              placeholder="Port (587)"
              className="input-field text-xs"
            />
            <input
              type="email"
              value={smtp.smtp_user}
              onChange={(e) => {
                const val = e.target.value;
                setSmtp((prev) => ({
                  ...prev,
                  smtp_user: val,
                  smtp_host: prev.smtp_host || (val.includes("@") ? "smtp.gmail.com" : ""),
                }));
              }}
              placeholder="Sender Email (your@gmail.com)"
              className="input-field text-xs"
            />
            <input
              type="password"
              value={smtp.smtp_password}
              onChange={(e) => setSmtp({ ...smtp, smtp_password: e.target.value })}
              placeholder="16-char Gmail App Password"
              className="input-field text-xs"
            />
            <input
              type="email"
              value={smtp.smtp_default_to}
              onChange={(e) => setSmtp({ ...smtp, smtp_default_to: e.target.value })}
              placeholder="Recipient Override (optional)"
              className="input-field text-xs"
            />
          </div>
          {!smtp.configured && (
            <div className="rounded-xl border border-[#C8FF32]/25 bg-[#C8FF32]/5 px-3.5 py-2.5 text-[11px] text-[#D5DAE3] leading-relaxed">
              <strong className="text-[#C8FF32]">Gmail / Google Workspace (e.g. @psgpolytech.ac.in):</strong>{" "}
              Use SMTP Host <code className="text-white">smtp.gmail.com</code>, Port <code className="text-white">587</code>,
              and generate a <strong>16-character App Password</strong> inside{" "}
              <a
                href="https://myaccount.google.com/apppasswords"
                target="_blank"
                rel="noreferrer"
                className="text-[#82F7D8] underline"
              >
                myaccount.google.com/apppasswords
              </a>{" "}
              (requires 2-Step Verification; normal Google password is blocked by Google SMTP).
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={savingSmtp} className="btn-primary text-xs">
              {savingSmtp
                ? "Testing & Saving..."
                : `Save & Send Test Email to ${smtp.smtp_default_to || user?.email || "Account"}`}
            </button>
            <button
              type="button"
              disabled={savingSmtp}
              onClick={() => handleSaveSmtp(null, false)}
              className="btn-secondary text-xs"
            >
              Save Without Test
            </button>
          </div>
        </form>

        {/* Security & Privacy */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <form onSubmit={handlePasswordChange} className="glass-card rounded-2xl p-6 space-y-3">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#A16207]" />
              Change Password
            </h3>
            <input
              type="password"
              required
              placeholder="Current password"
              value={passwords.current}
              onChange={(e) => setPasswords({ ...passwords, current: e.target.value })}
              className="input-field"
            />
            <input
              type="password"
              required
              minLength={8}
              placeholder="New password (min 8 chars)"
              value={passwords.next}
              onChange={(e) => setPasswords({ ...passwords, next: e.target.value })}
              className="input-field"
            />
            <button type="submit" className="btn-secondary text-xs">
              Update Password
            </button>
          </form>

          <div className="glass-card rounded-2xl p-6 space-y-3">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#C8FF32]" />
              Privacy & Data Control
            </h3>
            <p className="text-xs text-[#9CA3AF]">
              Microphone and webcam access are strictly opt-in during live interview sessions and never required on entry. You can export your profile, resumes, and interview records anytime.
            </p>
            <button type="button" onClick={handleExportData} className="btn-secondary text-xs">
              <Download className="w-4 h-4" /> Export My Data (JSON)
            </button>
          </div>
        </div>
      </PageReveal>
    </DashboardLayout>
  );
}
