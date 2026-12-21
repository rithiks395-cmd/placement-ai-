import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy, ExternalLink, Globe, Smartphone, Wifi } from "lucide-react";
import { useAuth } from "../../context/AuthContext";

/**
 * Reusable high-contrast scannable QR code panel with automatic same-Wi-Fi LAN IP
 * detection and Netlify origin detection so phones can scan immediately.
 */
export default function QRCodeCard({
  relativePath = "",
  title = "Scan with Phone",
  subtitle = "",
  accentLabel = "Mobile Sync",
}) {
  const { systemStatus } = useAuth();
  const [originInput, setOriginInput] = useState(() =>
    typeof window !== "undefined" ? window.location.origin : "http://localhost:5290"
  );
  const autoAppliedLanRef = useRef(false);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [qrError, setQrError] = useState("");

  useEffect(() => {
    if (autoAppliedLanRef.current || typeof window === "undefined") return;
    const lanIp = systemStatus?.lan_ip;
    const host = window.location.hostname;
    if (lanIp && (host === "localhost" || host === "127.0.0.1")) {
      const portPart = window.location.port ? `:${window.location.port}` : "";
      const suggested = `${window.location.protocol}//${lanIp}${portPart}`;
      setOriginInput((prev) =>
        prev.includes("localhost") || prev.includes("127.0.0.1") ? suggested : prev
      );
      autoAppliedLanRef.current = true;
    }
  }, [systemStatus?.lan_ip]);

  const cleanOrigin = originInput.trim().replace(/\/$/, "");
  const fullUrl = relativePath
    ? `${cleanOrigin}${relativePath.startsWith("/") ? "" : "/"}${relativePath}`
    : "";

  const isLocalhostOnly =
    cleanOrigin.includes("localhost") || cleanOrigin.includes("127.0.0.1");
  const isLanUrl = Boolean(systemStatus?.lan_ip && cleanOrigin.includes(systemStatus.lan_ip));

  useEffect(() => {
    let active = true;
    if (!fullUrl) {
      setQrDataUrl("");
      return;
    }
    QRCode.toDataURL(fullUrl, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: "M",
      color: {
        dark: "#090B0E",
        light: "#FFFFFF",
      },
    })
      .then((url) => {
        if (active) {
          setQrDataUrl(url);
          setQrError("");
        }
      })
      .catch((err) => {
        if (active) setQrError(err?.message || "Failed to generate QR code.");
      });
    return () => {
      active = false;
    };
  }, [fullUrl]);

  const handleCopy = async () => {
    if (!fullUrl) return;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures cleanly
    }
  };

  return (
    <div className="rounded-2xl border border-[#9D8CFF]/35 bg-[#11141A] p-4 sm:p-5 space-y-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-[#C8FF32]/15 border border-[#C8FF32]/35 text-[#C8FF32]">
            <Smartphone className="w-4 h-4" />
          </div>
          <div>
            <p className="text-sm font-bold text-white leading-tight">{title}</p>
            {subtitle && <p className="text-xs text-[#B4BCC9] mt-0.5">{subtitle}</p>}
          </div>
        </div>
        <span className="text-[10px] font-mono uppercase px-2.5 py-1 rounded-full bg-[#9D8CFF]/15 text-[#B9ADFF] border border-[#9D8CFF]/35">
          {accentLabel}
        </span>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-4">
        <div className="shrink-0 rounded-2xl bg-white p-2.5 shadow-lg">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={title}
              className="w-40 h-40 sm:w-44 sm:h-44 block rounded-lg"
            />
          ) : (
            <div className="w-40 h-40 flex items-center justify-center text-xs text-[#090B0E]">
              {qrError || "Generating QR..."}
            </div>
          )}
        </div>

        <div className="flex-1 w-full min-w-0 space-y-2.5 text-xs">
          <div>
            <label className="text-[11px] font-semibold text-[#B4BCC9] flex items-center gap-1.5 mb-1">
              <Globe className="w-3.5 h-3.5 text-[#82F7D8]" />
              Phone-Reachable URL Origin
            </label>
            <input
              type="url"
              value={originInput}
              onChange={(e) => setOriginInput(e.target.value)}
              placeholder="http://192.168.x.x:5190"
              className="input-field text-xs py-2 font-mono"
            />
            {isLanUrl ? (
              <p className="text-[11px] text-[#82F7D8] mt-1 flex items-center gap-1.5 leading-relaxed">
                <Wifi className="w-3.5 h-3.5 shrink-0" />
                Auto-detected Wi-Fi LAN origin — scan with any phone on the same Wi-Fi!
              </p>
            ) : isLocalhostOnly ? (
              <p className="text-[11px] text-[#B9ADFF] mt-1 leading-relaxed">
                On local Wi-Fi, replace <code className="text-[#C8FF32]">localhost</code> with your
                computer&apos;s LAN IP (e.g. <code className="text-white">http://192.168.1.10:5290</code>) so your phone can connect.
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="btn-secondary text-xs px-3 py-2 min-h-[44px]"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#82F7D8]" /> Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[#C8FF32]" /> Copy Link
                </>
              )}
            </button>
            {fullUrl && (
              <a
                href={fullUrl}
                target="_blank"
                rel="noreferrer"
                className="btn-secondary text-xs px-3 py-2 min-h-[44px]"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#9D8CFF]" /> Preview Mobile Page
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
