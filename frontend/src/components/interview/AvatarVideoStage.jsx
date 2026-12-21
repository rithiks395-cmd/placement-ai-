import { useEffect, useRef, useState } from "react";
import { ShieldAlert, Video } from "lucide-react";
import HumanInterviewer3D from "./HumanInterviewer3D";
import { resolveInterviewerProfile } from "../../utils/interviewerProfiles";
import { api } from "../../services/api";

/**
 * Renders the Live Human Interviewer viewport:
 * 1. Real-time photorealistic WebRTC stream (Tavus CVI Daily room, D-ID native WebRTC with ICE trickling,
 *    or HeyGen LiveAvatar LiveKit session) when credentials are configured on the backend.
 * 2. Articulated corporate Indian Male HR executive fallback (transparently labeled non-photorealistic demo fallback).
 */
const ZERO_LIP = { open: 0, wide: 0, round: 0 };

export default function AvatarVideoStage({
  avatarSession,
  profileId = "hr-1",
  panelProfiles = [],
  profileMeta,
  interviewState = "idle",
  emotion = "attentive",
  lipSync = { open: 0, wide: 0, round: 0 },
  studentAmplitude = 0,
}) {
  const remoteVideoRef = useRef(null);
  const pcRef = useRef(null);
  const [webrtcStatus, setWebrtcStatus] = useState("idle");
  const [webrtcError, setWebrtcError] = useState("");

  useEffect(() => {
    if (!avatarSession || avatarSession.mode !== "webrtc_photorealistic") return undefined;

    if (avatarSession.provider === "did" && avatarSession.offer) {
      let cancelled = false;
      const startDidWebRtc = async () => {
        setWebrtcStatus("connecting");
        try {
          const pc = new RTCPeerConnection({
            iceServers: avatarSession.ice_servers || [{ urls: "stun:stun.l.google.com:19302" }],
          });
          pcRef.current = pc;

          pc.onicecandidate = (event) => {
            if (!event.candidate || cancelled) return;
            api
              .post(`/avatars/sessions/${avatarSession.stream_id}/ice`, {
                candidate: event.candidate.candidate,
                sdp_mid: event.candidate.sdpMid,
                sdp_m_line_index: event.candidate.sdpMLineIndex,
                provider_session_id: avatarSession.provider_session_id || "",
              })
              .catch(() => {});
          };

          pc.ontrack = (event) => {
            if (remoteVideoRef.current && event.streams?.[0]) {
              remoteVideoRef.current.srcObject = event.streams[0];
              setWebrtcStatus("connected");
            }
          };

          await pc.setRemoteDescription(new RTCSessionDescription(avatarSession.offer));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);

          if (!cancelled) {
            await api.post(`/avatars/sessions/${avatarSession.stream_id}/sdp`, {
              answer,
              provider_session_id: avatarSession.provider_session_id || "",
            });
          }
        } catch (err) {
          if (!cancelled) {
            setWebrtcError(err.message || "WebRTC connection failed; using interactive executive fallback.");
            setWebrtcStatus("error");
          }
        }
      };

      startDidWebRtc();
      return () => {
        cancelled = true;
        if (pcRef.current) {
          pcRef.current.close();
          pcRef.current = null;
        }
      };
    }
    return undefined;
  }, [avatarSession]);

  const showTavus =
    avatarSession?.mode === "webrtc_photorealistic" &&
    avatarSession?.provider === "tavus" &&
    avatarSession?.conversation_url;

  const showDidVideo =
    avatarSession?.mode === "webrtc_photorealistic" &&
    avatarSession?.provider === "did" &&
    webrtcStatus !== "error";

  const showHeyGenNotice =
    avatarSession?.mode === "webrtc_photorealistic" &&
    avatarSession?.provider === "heygen" &&
    avatarSession?.livekit_url;

  const stateBadgeColors = {
    idle: "bg-[#0D1016]/90 text-[#9CA3AF] border-white/15",
    speaking: "bg-[#0D1016]/92 text-[#C8FF32] border-[#C8FF32]/55",
    responding: "bg-[#0D1016]/92 text-[#C8FF32] border-[#C8FF32]/55",
    listening: "bg-[#0D1016]/92 text-emerald-300 border-emerald-400/55",
    thinking: "bg-[#0D1016]/92 text-[#9D8CFF] border-[#9D8CFF]/55",
    processing: "bg-[#0D1016]/92 text-[#9D8CFF] border-[#9D8CFF]/55",
    interrupted: "bg-amber-500/25 text-amber-300 border-amber-400/50",
    completed: "bg-emerald-500/25 text-emerald-300 border-emerald-400/50",
  };

  const emotionBadgeColors = {
    disapproving: "bg-[#141416]/92 text-rose-300 border-rose-400/65",
    serious: "bg-[#141416]/90 text-rose-300 border-rose-400/55",
    corrective: "bg-amber-500/25 text-amber-200 border-amber-400/50",
    concerned: "bg-amber-500/25 text-amber-200 border-amber-400/50",
    skeptical: "bg-amber-500/20 text-amber-200 border-amber-400/45",
    approving: "bg-emerald-500/25 text-emerald-200 border-emerald-400/50",
    encouraging: "bg-[#141416]/90 text-emerald-300 border-emerald-400/60",
  };

  const badgeStyle =
    emotionBadgeColors[emotion] || stateBadgeColors[interviewState] || stateBadgeColors.idle;

  const uniquePanel = Array.from(
    new Set((panelProfiles && panelProfiles.length ? panelProfiles : [profileId]).map((p) => resolveInterviewerProfile(p).id))
  );
  const activeCanonId = resolveInterviewerProfile(profileId).id;
  const isMultiPanel = uniquePanel.length > 1 && !showTavus && !showDidVideo;

  return (
    <div className="relative w-full h-full min-h-[430px] rounded-3xl overflow-hidden border border-white/15 bg-[#0D1016]">
      {showTavus ? (
        <iframe
          src={avatarSession.conversation_url}
          title="Tavus Photorealistic AI Interviewer"
          allow="camera; microphone; autoplay; display-capture"
          className="w-full h-full min-h-[430px] border-0"
        />
      ) : showDidVideo ? (
        <div className="relative w-full h-full min-h-[430px] bg-black flex items-center justify-center">
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className="w-full h-full object-cover"
          />
          {webrtcStatus !== "connected" && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#0D1016]/90 text-xs text-[#C8FF32]">
              Connecting Photorealistic WebRTC Stream...
            </div>
          )}
        </div>
      ) : isMultiPanel ? (
        <div
          className={`w-full h-full min-h-[430px] p-3 grid gap-3 ${
            uniquePanel.length === 2 ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1 md:grid-cols-3"
          }`}
        >
          {uniquePanel.map((pid) => {
            const pInfo = resolveInterviewerProfile(pid);
            const isSpeakingThis = pid === activeCanonId;
            return (
              <div
                key={pid}
                className={`relative rounded-2xl overflow-hidden border transition-all duration-300 ${
                  isSpeakingThis
                    ? "border-2 border-[#C8FF32] shadow-glow"
                    : "border border-white/15 opacity-95"
                }`}
              >
                <HumanInterviewer3D
                  profileId={pid}
                  interviewState={isSpeakingThis ? interviewState : "listening"}
                  emotion={isSpeakingThis ? emotion : "attentive"}
                  lipSync={isSpeakingThis ? lipSync : ZERO_LIP}
                  studentAmplitude={studentAmplitude}
                />
                <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
                  <div className="px-2.5 py-1.5 rounded-xl bg-[#0D1016]/90 backdrop-blur-md border border-white/15">
                    <p className="text-[11px] font-bold text-white leading-tight">{pInfo.name}</p>
                    <p className="text-[10px] text-[#B4BCC9] leading-tight">{pInfo.track}</p>
                  </div>
                  <span
                    className={`text-[10px] font-mono uppercase px-2.5 py-1 rounded-full border ${
                      isSpeakingThis
                        ? "bg-[#C8FF32] text-[#090B0E] border-[#C8FF32] font-bold"
                        : "bg-[#0D1016]/90 text-[#82F7D8] border-[#82F7D8]/35"
                    }`}
                  >
                    {isSpeakingThis ? interviewState : "listening"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <HumanInterviewer3D
          profileId={profileId}
          interviewState={interviewState}
          emotion={emotion}
          lipSync={lipSync}
          studentAmplitude={studentAmplitude}
        />
      )}

      {/* Top Overlay for Single-Interviewer Stage */}
      {!isMultiPanel && (
        <div className="absolute top-4 left-4 right-4 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <div className="flex items-center gap-2.5 px-3.5 py-2 rounded-2xl bg-[#0D1016]/90 backdrop-blur-md border border-[#C8FF32]/30">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <div>
              <p className="text-xs font-bold text-white leading-tight">
                {profileMeta?.name || resolveInterviewerProfile(profileId).name}
              </p>
              <p className="text-[10px] text-zinc-300 leading-tight">
                {profileMeta?.role || resolveInterviewerProfile(profileId).role}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`text-[11px] font-mono uppercase px-3 py-1.5 rounded-full border backdrop-blur-md transition-colors duration-300 ${badgeStyle}`}
            >
              {interviewState} · {emotion}
            </span>
          </div>
        </div>
      )}

      {/* Bottom Transparency Banner when running local 3D Fallback or HeyGen LiveKit Token */}
      {!showTavus && !showDidVideo && (
        <div className="absolute bottom-3 left-4 right-4 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0D1016]/90 backdrop-blur-md border border-[#C8FF32]/25 text-[11px] text-zinc-200">
            {webrtcError ? (
              <>
                <ShieldAlert className="w-3.5 h-3.5 text-amber-300" />
                <span>{webrtcError}</span>
              </>
            ) : showHeyGenNotice ? (
              <>
                <Video className="w-3.5 h-3.5 text-emerald-300" />
                <span>
                  HeyGen LiveAvatar LiveKit token ready (`{avatarSession.stream_id}`). Install{" "}
                  <code className="text-[#C8FF32]">@heygen/liveavatar-web-sdk</code> for WebRTC video mounting.
                </span>
              </>
            ) : (
              <>
                <Video className="w-3.5 h-3.5 text-[#C8FF32]" />
                <span>
                  Demo Fallback Mode (Interactive Executive Rig — Not Photorealistic Video) · Configure{" "}
                  <code className="text-[#C8FF32]">TAVUS_API_KEY</code>,{" "}
                  <code className="text-[#C8FF32]">DID_API_KEY</code> or{" "}
                  <code className="text-[#C8FF32]">HEYGEN_API_KEY</code> for Real-Time Human Video
                </span>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
