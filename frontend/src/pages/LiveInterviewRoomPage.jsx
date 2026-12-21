import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  BarChart2,
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  Loader2,
  LogOut,
  Mic,
  MicOff,
  PhoneOff,
  RotateCcw,
  Send,
  Settings2,
  Sparkles,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from "lucide-react";
import BrandLogo from "../components/ui/BrandLogo";
import AvatarVideoStage from "../components/interview/AvatarVideoStage";
import { useBodyLanguageAnalyzer } from "../hooks/useBodyLanguageAnalyzer";
import { useConversationalVoice } from "../hooks/useConversationalVoice";
import { useAuth } from "../context/AuthContext";
import { api } from "../services/api";
import { sendSimpleReportRelayEmail } from "../services/emailRelay";
import { evaluateAndReplySimulation } from "../utils/simulationEngine";
import { Link, useNavigate, useParams } from "../utils/router";
import { INTERVIEWER_PROFILES, resolveInterviewerProfile } from "../utils/interviewerProfiles";

const FAREWELL_TEXT =
  "Thank you for attending the interview. It was nice speaking with you. Your performance report is being prepared. All the best for your placement preparation.";

async function dispatchAutoReportRelay({
  storageKey,
  delivery,
  sessionObj,
  reportObj,
  mobilePath,
  user,
  systemStatus,
}) {
  if (delivery) {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(delivery));
    } catch {}
  }
  if (delivery?.status === "sent") return;
  const recipient = (delivery?.recipient || user?.email || "").trim();
  if (!recipient) return;

  const lanPrefix =
    typeof window !== "undefined" &&
    systemStatus?.lan_ip &&
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
      ? `${window.location.protocol}//${systemStatus.lan_ip}${window.location.port ? `:${window.location.port}` : ""}`
      : typeof window !== "undefined"
      ? window.location.origin
      : "";

  const relayRes = await sendSimpleReportRelayEmail({
    toEmail: recipient,
    candidateName: user?.full_name || "Candidate",
    roleTitle: sessionObj?.role_title || "Mock Interview",
    companyName: sessionObj?.company_name || "General Campus Placement",
    overallScore: reportObj?.overall_score ?? sessionObj?.overall_score ?? 0,
    verdict: reportObj?.readiness_verdict || "Interview Complete",
    summary: reportObj?.executive_summary || "",
    strengths: reportObj?.strengths || [],
    improvements: reportObj?.learning_recommendations || [],
    mobileUrl: mobilePath ? `${lanPrefix}${mobilePath}` : "",
  });
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(relayRes));
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("placement_ai_delivery_updated", {
          detail: { storageKey, delivery: relayRes },
        })
      );
    }
  } catch {}
}

const PROFILE_CATALOG = Object.fromEntries(
  INTERVIEWER_PROFILES.flatMap((p) => {
    const entry = {
      id: p.id,
      name: p.name,
      role: p.role,
      voice_gender: p.voiceGender,
    };
    return [[p.id, entry], ...p.legacyIds.map((lid) => [lid, entry])];
  })
);

export default function LiveInterviewRoomPage() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const { user, systemStatus } = useAuth();
  const isSimulationMode = !sessionId;
  const [simConfig, setSimConfig] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem("placement_ai_sim_config") || "{}");
    } catch {
      return {};
    }
  });

  const [session, setSession] = useState(null);
  const [avatarSession, setAvatarSession] = useState(null);
  const [panelIds, setPanelIds] = useState(() =>
    Array.isArray(simConfig.panel_profiles) && simConfig.panel_profiles.length > 0
      ? simConfig.panel_profiles
      : [simConfig.interviewer_profile || "hr-1"]
  );
  const [profileId, setProfileId] = useState(
    (Array.isArray(simConfig.panel_profiles) && simConfig.panel_profiles[0]) ||
      simConfig.interviewer_profile ||
      "hr-1"
  );
  const [personalityId, setPersonalityId] = useState(simConfig.interviewer_personality || "hr");

  // Transcript & conversation state
  const [transcript, setTranscript] = useState([]);
  const [simStep, setSimStep] = useState(0);
  const [simDone, setSimDone] = useState(false);
  const [simHint, setSimHint] = useState(
    `Hello ${user?.full_name?.split(" ")[0] || "there"}, nice to meet you! Let's start—tell me about yourself and the technologies or projects you've worked on.`
  );
  const [simSampleInput, setSimSampleInput] = useState(
    "My name is Rithik. I am studying Information Technology. I have experience with Java, HTML, CSS, SQL, and IoT projects."
  );

  const [draftAnswer, setDraftAnswer] = useState("");
  const [answerMode, setAnswerMode] = useState("text");
  const [interviewState, setInterviewState] = useState("idle"); // idle | speaking | listening | thinking | processing | responding | interrupted
  const [emotion, setEmotion] = useState("greeting");
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState("");

  // Optional non-intrusive feedback drawer (Section 13)
  const [showEvalPanel, setShowEvalPanel] = useState(false);
  const [evaluations, setEvaluations] = useState([]);
  const [showEndConfirm, setShowEndConfirm] = useState(false);

  // Bottom bar settings & hands-free toggles
  const [showSettings, setShowSettings] = useState(false);
  const [handsFree, setHandsFree] = useState(true);
  const [bargeInEnabled, setBargeInEnabled] = useState(true);

  // Student optional local webcam
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraErr, setCameraErr] = useState("");
  const videoRef = useRef(null);
  const camStreamRef = useRef(null);
  const transcriptEndRef = useRef(null);
  const spokenTurnKeyRef = useRef("");
  const isSubmittingRef = useRef(false);
  const getVisualSummaryRef = useRef(() => ({ camera_enabled: false, samples_analyzed: 0 }));

  const profileMeta = PROFILE_CATALOG[profileId] || PROFILE_CATALOG["male-hr"];

  const handleSubmitText = useCallback(
    async (textToSend, modeOverride) => {
      const cleaned = (textToSend ?? draftAnswer).trim();
      if (!cleaned || isSubmittingRef.current) return;
      isSubmittingRef.current = true;
      setError("");

      const usedMode = modeOverride || answerMode;
      setDraftAnswer("");

      // Append candidate turn cleanly to live transcript
      setTranscript((prev) => [
        ...prev,
        { id: `cand-${Date.now()}`, speaker: "candidate", text: cleaned },
      ]);

      if (isSimulationMode) {
        setInterviewState("processing");
        setEmotion("thoughtful");
        setTimeout(() => {
          setInterviewState("thinking");
          setTimeout(() => {
            const next = evaluateAndReplySimulation({
              step: simStep,
              currentQuestionText: simHint,
              studentText: cleaned,
              roleTitle: simConfig.role_title || "Software Developer",
            });
            const evalWithEmotion = {
              ...next.evaluation,
              interviewer_emotion: next.interviewer_emotion,
            };

            if (simStep >= 3) {
              setSimDone(true);
              const needsCorrection =
                (next.evaluation.incorrect_info || []).length > 0 ||
                next.evaluation.weighted_score < 55;
              setEmotion(needsCorrection ? next.interviewer_emotion : "farewell");
              setInterviewState("responding");
              const finalSpeech = needsCorrection
                ? next.question_text
                : `${next.question_text} ${FAREWELL_TEXT}`.trim();
              const nextSpeakerId = panelIds[(simStep + 1) % panelIds.length] || profileId;
              setProfileId(nextSpeakerId);
              const finalTurnMsg = {
                id: `ai-bye-${Date.now()}`,
                speaker: "interviewer",
                speaker_profile_id: nextSpeakerId,
                text: finalSpeech,
              };
              setTranscript((prev) => {
                const nextT = [...prev, finalTurnMsg];
                setEvaluations((prevEv) => {
                  const nextEv = [...prevEv, evalWithEmotion];
                  buildAndSaveDemoReport(nextEv, nextT, getVisualSummaryRef.current());
                  return nextEv;
                });
                return nextT;
              });
              isSubmittingRef.current = false;
              return;
            }

            const nextSimIdx = simStep + 1;
            const nextSpeakerId = panelIds[nextSimIdx % panelIds.length] || profileId;
            setProfileId(nextSpeakerId);
            setSimStep(nextSimIdx);
            setSimHint(next.question_text);
            setSimSampleInput(next.sample_hint);
            setEmotion(next.interviewer_emotion);
            setInterviewState("responding");
            setTranscript((prev) => [
              ...prev,
              {
                id: `ai-${Date.now()}`,
                speaker: "interviewer",
                speaker_profile_id: nextSpeakerId,
                text: next.question_text,
              },
            ]);
            setEvaluations((prev) => [...prev, evalWithEmotion]);
            isSubmittingRef.current = false;
          }, 650);
        }, 420);
        return;
      }

      // Live Backend LLM Flow
      setInterviewState("processing");
      setEmotion("thoughtful");
      try {
        setInterviewState("thinking");
        const res = await api.post(`/interviews/${session.id}/answer`, {
          answer_text: cleaned,
          answer_mode: usedMode,
          duration_seconds: elapsed,
          visual_metrics: cameraOn ? getVisualSummaryRef.current() : undefined,
        });
        setSession(res.session);
        if (res.evaluated_turn) {
          setEvaluations((prev) => [...prev, res.evaluated_turn]);
        }

        if (res.next_turn) {
          const spk = res.next_turn.speaker_profile_id || panelIds[0] || profileId;
          setProfileId(spk);
          setEmotion(res.next_turn.interviewer_emotion || "inquisitive");
          setInterviewState("responding");
          setTranscript((prev) => [
            ...prev,
            {
              id: res.next_turn.id,
              speaker: "interviewer",
              speaker_profile_id: spk,
              text: res.next_turn.question_text,
            },
          ]);
          if (avatarSession?.mode === "webrtc_photorealistic" && avatarSession?.stream_id) {
            api
              .post(`/avatars/sessions/${avatarSession.stream_id}/speak`, {
                text: res.next_turn.question_text,
                provider_session_id: avatarSession.provider_session_id || "",
              })
              .catch(() => {});
          }
        } else {
          const bye = res.farewell_message || FAREWELL_TEXT;
          setEmotion("farewell");
          setInterviewState("responding");
          setTranscript((prev) => [
            ...prev,
            { id: `bye-${Date.now()}`, speaker: "interviewer", text: bye },
          ]);
          dispatchAutoReportRelay({
            storageKey: `placement_ai_delivery_${res.session.id}`,
            delivery: res.email_delivery,
            sessionObj: res.session,
            reportObj: res.report || res.session,
            mobilePath: res.mobile_report_path || "",
            user,
            systemStatus,
          }).catch(() => {});
          let moved = false;
          const finishReport = () => {
            if (moved) return;
            moved = true;
            stopCamera();
            navigate(`/reports/${res.session.id}`);
          };
          speak(bye, finishReport);
          setTimeout(finishReport, 4000);
        }
      } catch (err) {
        setError(err.message || "Failed to process response.");
        setInterviewState("listening");
      } finally {
        isSubmittingRef.current = false;
      }
    },
    [answerMode, avatarSession, cameraOn, draftAnswer, elapsed, isSimulationMode, navigate, session?.id, simConfig.role_title, simHint, simStep, systemStatus, user]
  );

  const {
    sttSupported,
    ttsSupported,
    audioUnlocked,
    speechBlocked,
    unlockAudio,
    isMicOn,
    isVadSpeech,
    micAmplitude,
    interimText,
    sttError,
    silenceProgress,
    isSpeaking,
    ttsEnabled,
    setTtsEnabled,
    ttsRate,
    setTtsRate,
    voiceLocale,
    setVoiceLocale,
    lipSync,
    devices,
    selectedMicId,
    setSelectedMicId,
    selectedCamId,
    setSelectedCamId,
    startMic,
    stopMic,
    speak,
    stopSpeaking,
    resetDraftBuffer,
  } = useConversationalVoice({
    handsFree,
    silenceDelayMs: 1900,
    bargeInEnabled,
    voiceGender: profileMeta.voice_gender,
    neuralTtsEnabled: Boolean(systemStatus?.neural_tts_configured),
    onAutoSubmitTurn: (autoText) => {
      handleSubmitText(autoText, "voice");
    },
    onInterrupted: () => {
      setInterviewState("interrupted");
      setEmotion("attentive");
      setTimeout(() => {
        setInterviewState("listening");
      }, 550);
    },
  });

  const isMicOnRef = useRef(isMicOn);
  isMicOnRef.current = isMicOn;

  // Load real interview session & avatar provider session
  useEffect(() => {
    let activeStreamId = "";
    let activeProvSession = "";

    const init = async () => {
      let roleName = simConfig.role_title || "Full Stack Developer";
      let company = simConfig.company_name || "";
      let pId = simConfig.interviewer_profile || "male-hr";
      let persId = simConfig.interviewer_personality || "hr";

      if (sessionId) {
        try {
          const s = await api.get(`/interviews/${sessionId}`);
          setSession(s);
          setElapsed(s.duration_seconds || 0);
          pId = s.interviewer_profile || pId;
          persId = s.interviewer_personality || persId;
          setProfileId(pId);
          setPersonalityId(persId);
          roleName = s.role_title;
          company = s.company_name || "";

          const loadedPanel =
            Array.isArray(s.panel_profiles) && s.panel_profiles.length > 0
              ? s.panel_profiles
              : [s.interviewer_profile || pId];
          setPanelIds(loadedPanel);
          const initialTranscript = [];
          const evals = [];
          (s.turns || []).forEach((t) => {
            initialTranscript.push({
              id: t.id,
              speaker: "interviewer",
              speaker_profile_id: t.speaker_profile_id || loadedPanel[0],
              text: t.question_text,
            });
            if (t.answer_text) {
              initialTranscript.push({ id: `${t.id}-ans`, speaker: "candidate", text: t.answer_text });
            }
            if (t.weighted_score !== null && t.weighted_score !== undefined) {
              evals.push(t);
            }
          });
          const lastSpeaker = [...initialTranscript].reverse().find((m) => m.speaker === "interviewer")?.speaker_profile_id;
          if (lastSpeaker) setProfileId(lastSpeaker);
          setTranscript(initialTranscript);
          setEvaluations(evals);
        } catch (err) {
          setError(err.message);
        }
      } else {
        setTranscript([
          { id: "sim-0", speaker: "interviewer", speaker_profile_id: pId, text: simHint },
        ]);
      }

      try {
        const av = await api.post("/avatars/sessions", {
          session_id: sessionId || "simulation-preview",
          profile_id: pId,
          personality_id: persId,
          role_title: roleName,
          company_name: company,
        });
        setAvatarSession(av);
        activeStreamId = av.stream_id || "";
        activeProvSession = av.provider_session_id || "";
      } catch {
        // Fallback to local 3D human gracefully
      }
    };

    init();

    return () => {
      if (activeStreamId) {
        api
          .delete(`/avatars/sessions/${activeStreamId}?provider_session_id=${encodeURIComponent(activeProvSession)}`)
          .catch(() => {});
      }
    };
  }, [sessionId]);

  // Timer tick
  useEffect(() => {
    if ((session && session.status === "completed") || simDone) return;
    const iv = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(iv);
  }, [session, simDone]);

  // Auto-scroll transcript
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [transcript, interimText]);

  // Trigger AI speech + speaking animation whenever a new interviewer turn arrives
  const latestInterviewerMsg = [...transcript].reverse().find((m) => m.speaker === "interviewer");

  useEffect(() => {
    if (!latestInterviewerMsg || latestInterviewerMsg.id === spokenTurnKeyRef.current) return;
    spokenTurnKeyRef.current = latestInterviewerMsg.id;

    if (ttsEnabled) {
      setInterviewState("speaking");
      speak(latestInterviewerMsg.text, () => {
        setInterviewState(isMicOnRef.current ? "listening" : "idle");
      });
    } else {
      setInterviewState(isMicOnRef.current ? "listening" : "idle");
    }
  }, [latestInterviewerMsg, speak, ttsEnabled]);

  // Sync visual state when mic toggles cleanly
  useEffect(() => {
    if (isSpeaking) {
      setInterviewState("speaking");
    } else if (isMicOn && interviewState === "idle") {
      setInterviewState("listening");
    } else if (!isMicOn && interviewState === "listening") {
      setInterviewState("idle");
    }
  }, [isMicOn, isSpeaking, interviewState]);

  const {
    metrics: visualMetrics,
    calibrateEyeLine,
    resetVisualMetrics,
    getSessionSummary: getVisualSummary,
  } = useBodyLanguageAnalyzer({ videoRef, enabled: cameraOn });
  getVisualSummaryRef.current = getVisualSummary;

  const stopCamera = () => {
    if (camStreamRef.current) {
      camStreamRef.current.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
  };

  useEffect(() => {
    if (cameraOn && videoRef.current && camStreamRef.current) {
      videoRef.current.srcObject = camStreamRef.current;
      videoRef.current.play?.().catch(() => {});
    }
  }, [cameraOn]);

  const toggleCamera = async () => {
    if (cameraOn) {
      stopCamera();
      return;
    }
    setCameraErr("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraErr("Camera API unavailable in this browser.");
      return;
    }
    try {
      const videoConstraint = selectedCamId ? { deviceId: { exact: selectedCamId } } : true;
      const stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraint, audio: false });
      camStreamRef.current = stream;
      setCameraOn(true);
      requestAnimationFrame(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      });
    } catch {
      setCameraErr("Camera permission declined. Continuing in audio/avatar mode.");
    }
  };

  useEffect(() => () => stopCamera(), []);

  const toggleMic = () => {
    unlockAudio();
    if (isMicOn) {
      stopMic();
      setInterviewState(isSpeaking ? "speaking" : "idle");
    } else {
      setAnswerMode("voice");
      startMic((chunk) => {
        setDraftAnswer((prev) => (prev ? `${prev} ${chunk}` : chunk));
      });
      if (!isSpeaking) setInterviewState("listening");
    }
  };

  const joinVoiceCall = async () => {
    unlockAudio();
    setAnswerMode("voice");
    if (!isMicOn) {
      await startMic((chunk) => {
        setDraftAnswer((prev) => (prev ? `${prev} ${chunk}` : chunk));
      });
    }
    if (latestInterviewerMsg?.text && ttsEnabled) {
      setInterviewState("speaking");
      speak(latestInterviewerMsg.text, () => {
        setInterviewState("listening");
      });
    } else {
      setInterviewState("listening");
    }
  };

  const buildAndSaveDemoReport = (evalList, transcriptList, bodySummary) => {
    const used = evalList.length
      ? evalList
      : [
          {
            turn_number: 1,
            weighted_score: 70,
            technical_accuracy: 70,
            relevance: 72,
            completeness: 68,
            communication_clarity: 74,
            problem_solving: 68,
            correct_concepts: ["Baseline conversational participation"],
            missing_concepts: ["Detailed technical depth"],
            incorrect_info: [],
            improved_sample_answer: "Anchor answers with architecture choices, constraints, and concrete results.",
            explanation: "Demo Simulation Assessment generated from session participation.",
          },
        ];
    const avg = (k) =>
      Math.round((used.reduce((a, b) => a + (b[k] ?? 50), 0) / used.length) * 10) / 10;
    const candidateAnswers = transcriptList.filter((m) => m.speaker === "candidate");
    const interviewerQs = transcriptList.filter((m) => m.speaker === "interviewer");
    const overall = avg("weighted_score");
    const verdict =
      overall >= 80
        ? "Demo Preview — Strong Contender"
        : overall >= 55
        ? "Demo Preview — Developing"
        : "Demo Preview — Needs Intensive Practice";
    const collectedErrors = used.flatMap((u) => u.incorrect_info || []);
    const collectedMissing = used.flatMap((u) => u.missing_concepts || []);

    const demoPayload = {
      is_demo: true,
      session: {
        id: "demo",
        role_title: simConfig.role_title || "Full Stack Developer",
        company_name: simConfig.company_name || "Demo Simulation Panel",
        interview_category: simConfig.interview_category || "technical",
        difficulty: "adaptive",
        duration_seconds: elapsed,
        overall_score: overall,
        technical_score: avg("technical_accuracy"),
        relevance_score: avg("relevance"),
        completeness_score: avg("completeness"),
        communication_score: avg("communication_clarity"),
        problem_solving_score: avg("problem_solving"),
        visual_metrics: bodySummary || getVisualSummaryRef.current(),
        completed_at: new Date().toISOString(),
      },
      visual_metrics: bodySummary || getVisualSummaryRef.current(),
      report: {
        id: "demo-report",
        overall_score: overall,
        readiness_verdict: verdict,
        executive_summary:
          "Honest Demo Simulation Report reflecting accuracy, relevance, and factual misconception checks from your session. Configure GEMINI_API_KEY or OPENAI_API_KEY for full LLM evaluation.",
        strengths:
          overall >= 65
            ? ["Clear conversational delivery", "Grounded answers in practical concepts"]
            : ["Completed simulated panel practice", "Identified priority fundamentals to review"],
        weaknesses:
          collectedErrors.length > 0
            ? collectedErrors.slice(0, 3)
            : ["Add quantified latency/scale numbers where applicable"],
        skill_gaps:
          collectedMissing.length > 0
            ? [...new Set(collectedMissing)].slice(0, 4)
            : ["System Scaling Tradeoffs", "Cache Invalidation"],
        learning_recommendations: [
          "Review highlighted corrections and practice structured answers aloud",
          "Configure live LLM credentials in .env or Settings to unlock custom resume & JD scoring",
        ],
        ai_provider_used: "demo_simulation_evaluator",
      },
      turns: used.map((ev, idx) => ({
        id: `demo-t-${idx}`,
        turn_number: idx + 1,
        question_text: interviewerQs[idx]?.text || `Question ${idx + 1}`,
        question_type: idx === 0 ? "intro" : "follow_up",
        difficulty_level: idx >= 1 ? "hard" : "medium",
        answer_text: candidateAnswers[idx]?.text || "(Demo turn)",
        technical_accuracy: ev.technical_accuracy,
        relevance: ev.relevance,
        completeness: ev.completeness,
        communication_clarity: ev.communication_clarity,
        problem_solving: ev.problem_solving,
        weighted_score: ev.weighted_score,
        correct_concepts: ev.correct_concepts || [],
        missing_concepts: ev.missing_concepts || [],
        incorrect_info: ev.incorrect_info || [],
        improved_sample_answer: ev.improved_sample_answer || "Include exact architectural tradeoffs and metrics.",
        explanation: ev.explanation,
        suggested_next_topic: collectedErrors.length > 0 ? "Core Fundamentals Review" : "Database Scaling",
      })),
    };
    sessionStorage.setItem("placement_ai_demo_report", JSON.stringify(demoPayload));
    api
      .post("/reports/demo-email", {
        session: demoPayload.session,
        report: demoPayload.report,
        turns: demoPayload.turns,
        mobile_base_url: window.location.origin,
      })
      .then((res) =>
        dispatchAutoReportRelay({
          storageKey: "placement_ai_delivery_demo",
          delivery: res?.email_delivery,
          sessionObj: demoPayload.session,
          reportObj: demoPayload.report,
          mobilePath: res?.mobile_path || "",
          user,
          systemStatus,
        })
      )
      .catch(() =>
        dispatchAutoReportRelay({
          storageKey: "placement_ai_delivery_demo",
          delivery: { status: "smtp_not_configured", recipient: user?.email || "" },
          sessionObj: demoPayload.session,
          reportObj: demoPayload.report,
          mobilePath: "",
          user,
          systemStatus,
        })
      );
  };

  const handleEndInterview = async () => {
    setShowEndConfirm(false);
    const bodySummary = getVisualSummaryRef.current();
    stopMic();
    stopSpeaking();
    stopCamera();
    if (isSimulationMode) {
      setSimDone(true);
      setEmotion("farewell");
      setInterviewState("completed");
      const finalTranscript = [
        ...transcript,
        { id: `bye-${Date.now()}`, speaker: "interviewer", text: FAREWELL_TEXT },
      ];
      setTranscript(finalTranscript);
      buildAndSaveDemoReport(evaluations, finalTranscript, bodySummary);
      let moved = false;
      const goReport = () => {
        if (moved) return;
        moved = true;
        navigate("/reports/demo");
      };
      speak(FAREWELL_TEXT, goReport);
      setTimeout(goReport, 3800);
      return;
    }
    if (!session) {
      navigate("/dashboard");
      return;
    }
    try {
      const done = await api.post(`/interviews/${session.id}/complete`, {
        visual_metrics: bodySummary,
      });
      dispatchAutoReportRelay({
        storageKey: `placement_ai_delivery_${done.id}`,
        delivery: done.email_delivery,
        sessionObj: done,
        reportObj: done.report || done,
        mobilePath: done.mobile_report_path || "",
        user,
        systemStatus,
      }).catch(() => {});
      setEmotion("farewell");
      setInterviewState("completed");
      let moved = false;
      const goReport = () => {
        if (moved) return;
        moved = true;
        navigate(`/reports/${done.id}`);
      };
      speak(done.farewell_message || FAREWELL_TEXT, goReport);
      setTimeout(goReport, 3800);
    } catch (err) {
      setError(err.message || "Answer at least one question before ending to generate a report.");
    }
  };

  const replaySimulation = () => {
    const firstQ = `Hello ${user?.full_name?.split(" ")[0] || "there"}, nice to meet you! Let's start—tell me about yourself and the technologies or projects you've worked on.`;
    setSimStep(0);
    setSimDone(false);
    setEvaluations([]);
    resetVisualMetrics();
    setDraftAnswer("");
    resetDraftBuffer();
    setEmotion("greeting");
    setSimHint(firstQ);
    setSimSampleInput(
      "My name is Rithik. I am studying Information Technology. I have experience with Java, HTML, CSS, SQL, and IoT projects."
    );
    spokenTurnKeyRef.current = "";
    setTranscript([{ id: `sim-${Date.now()}`, speaker: "interviewer", text: firstQ }]);
  };

  const formatTime = (sec) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const totalQ = isSimulationMode ? 4 : session?.total_questions || 6;
  const currentQNum = isSimulationMode
    ? Math.min(totalQ, simStep + 1)
    : session?.current_question_index || 1;
  const progressPct = Math.min(100, Math.round((currentQNum / totalQ) * 100));

  return (
    <div className="min-h-screen bg-[#090B0E] text-white flex flex-col overflow-x-hidden">
      {/* TOP BAR (Section 8) */}
      <header className="min-h-16 px-4 sm:px-6 py-2 border-b border-white/[0.08] bg-[#0D1016]/95 backdrop-blur-xl flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-4 min-w-0">
          <Link to="/dashboard">
            <BrandLogo compact />
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold text-[#C8FF32] truncate">
                {isSimulationMode
                  ? simConfig.role_title || "Full Stack Developer"
                  : session?.role_title || "Live AI Interview"}
              </span>
              <span className="text-[11px] font-mono font-bold uppercase px-2 py-0.5 rounded-full bg-[#C8FF32] text-[#090B0E]">
                {isSimulationMode ? simConfig.interview_category || "mixed" : session?.interview_category || "mixed"}
              </span>
              <span className="hidden sm:inline-block text-[11px] font-mono font-semibold uppercase px-2 py-0.5 rounded-full bg-white/[0.06] text-[#C8FF32] border border-[#C8FF32]/30">
                {personalityId} mode
              </span>
            </div>
            <p className="text-[11px] text-[#9CA3AF] truncate">
              {isSimulationMode
                ? "Demo Simulation Mode (Local 3D Human + Conversational Preview)"
                : `Live Session · ${avatarSession?.mode === "webrtc_photorealistic" ? `${avatarSession.provider} WebRTC` : "3D Human Fallback"}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.06] border border-[#C8FF32]/30 text-xs">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-[#9CA3AF]">Connection:</span>
            <span className="text-[#C8FF32] font-bold">
              {avatarSession?.mode === "webrtc_photorealistic" ? "WebRTC HD" : "Studio Active"}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              stopMic();
              stopSpeaking();
              stopCamera();
              navigate("/dashboard");
            }}
            className="btn-secondary text-xs px-3.5 py-2"
          >
            <LogOut className="w-3.5 h-3.5" />
            Exit Room
          </button>
        </div>
      </header>

      {/* MAIN VIDEO CONFERENCING STAGE */}
      <main className="flex-1 p-3 sm:p-6 max-w-[1600px] w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
        {/* LEFT / MAIN AREA (65% -> 8 cols): Photorealistic / 3D Human Interviewer */}
        <div className="lg:col-span-8 flex flex-col gap-4 min-w-0">
          {(!isMicOn || speechBlocked || !audioUnlocked) && !simDone && (
            <div className="rounded-2xl border-2 border-[#090B0E] bg-[#C8FF32] px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-glow">
              <div className="flex items-center gap-2.5 text-xs font-bold text-[#090B0E]">
                <Mic className="w-4 h-4 text-[#090B0E] shrink-0" />
                <span>
                  {speechBlocked
                    ? "Browser paused audio autoplay. Click to unlock interviewer voice & start hands-free conversation:"
                    : "Activate 2-way hands-free voice call so the interviewer hears you and replies aloud automatically:"}
                </span>
              </div>
              <button
                type="button"
                onClick={joinVoiceCall}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#090B0E] text-[#C8FF32] hover:brightness-110 font-bold text-xs px-4 py-2 shrink-0 transition-all"
              >
                <Volume2 className="w-3.5 h-3.5" />
                Start Live Voice Call
              </button>
            </div>
          )}
          {error && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-400/40 px-4 py-2.5 text-xs font-semibold text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}
          {cameraErr && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-400/40 px-4 py-2 text-xs font-semibold text-white">
              {cameraErr}
            </div>
          )}

          <div className="relative flex-1 min-h-[440px] lg:min-h-[540px]">
            <AvatarVideoStage
              avatarSession={avatarSession}
              profileId={profileId}
              panelProfiles={panelIds}
              profileMeta={profileMeta}
              interviewState={interviewState}
              emotion={emotion}
              lipSync={lipSync}
              studentAmplitude={micAmplitude}
            />

            {/* Floating Student Video Window (Section 9) */}
            <div className="absolute bottom-3 right-3 sm:right-4 w-32 sm:w-44 z-20 rounded-2xl overflow-hidden border border-white/15 bg-[#0D1016]/95 backdrop-blur-xl shadow-2xl">
              {cameraOn ? (
                <video
                  ref={videoRef}
                  autoPlay
                  muted
                  playsInline
                  className="w-full h-32 object-cover"
                />
              ) : (
                <div className="w-full h-28 flex flex-col items-center justify-center bg-gradient-to-br from-[#18181B] to-[#27272A]">
                  <div className="w-11 h-11 rounded-full bg-[#C8FF32]/25 border border-[#C8FF32]/40 flex items-center justify-center font-bold text-white">
                    {(user?.full_name || "S")[0]}
                  </div>
                  <p className="text-[10px] text-zinc-300 mt-1.5">Camera Off (Audio/Text)</p>
                </div>
              )}
              <div className="px-2.5 py-1.5 flex items-center justify-between bg-black/50 text-[10px]">
                <span className="text-white font-medium truncate">
                  {user?.full_name || "Candidate"}
                </span>
                <span className={isVadSpeech ? "text-emerald-300 font-semibold" : "text-zinc-300"}>
                  {isMicOn ? (isVadSpeech ? "Speaking" : "Mic On") : "Muted"}
                </span>
              </div>
            </div>
          </div>

          {/* BOTTOM CONTROL BAR (Section 8) */}
          <div className="glass-card rounded-2xl px-5 py-3 flex flex-wrap items-center justify-between gap-3 border border-white/10">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={toggleMic}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                  isMicOn
                    ? "bg-emerald-600 text-white border border-emerald-700 shadow-sm"
                    : "bg-[#C8FF32] text-[#090B0E] border border-[#090B0E] font-bold hover:brightness-105"
                }`}
              >
                {isMicOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                {isMicOn ? "Mic Live (Hands-Free)" : "Enable Microphone"}
              </button>

              <button
                type="button"
                onClick={toggleCamera}
                className={`btn-secondary text-xs px-3.5 py-2.5 ${
                  cameraOn ? "border-[#C8FF32]/40 text-[#C8FF32]" : ""
                }`}
              >
                {cameraOn ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4" />}
                <span className="hidden sm:inline">{cameraOn ? "Camera On" : "Camera"}</span>
              </button>

              {ttsSupported && (
                <button
                  type="button"
                  onClick={() => {
                    if (ttsEnabled) stopSpeaking();
                    setTtsEnabled(!ttsEnabled);
                  }}
                  className="btn-secondary text-xs px-3.5 py-2.5"
                >
                  {ttsEnabled ? (
                    <Volume2 className="w-4 h-4 text-[#C8FF32]" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-[#9CA3AF]" />
                  )}
                  <span className="hidden sm:inline">{ttsEnabled ? "Voice On" : "Muted"}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowSettings((s) => !s)}
                className={`btn-secondary text-xs px-3.5 py-2.5 ${
                  showSettings ? "border-[#9D8CFF] text-white" : ""
                }`}
              >
                <Settings2 className="w-4 h-4" />
                <span className="hidden sm:inline">Studio Settings</span>
              </button>

              <button
                type="button"
                onClick={() => setShowEvalPanel((v) => !v)}
                className="btn-secondary text-xs px-3.5 py-2.5"
                title="Optional Evaluation Drawer"
              >
                <BarChart2 className="w-4 h-4 text-[#C8FF32]" />
                <span className="hidden sm:inline">Notes ({evaluations.length})</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowEndConfirm(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-rose-500/20 text-rose-300 border border-rose-600/35 hover:bg-rose-500/30 transition-colors"
            >
              <PhoneOff className="w-4 h-4" />
              End Interview
            </button>
          </div>
        </div>

        {/* RIGHT PANEL (35% -> 4 cols): Current Question, Conversation Transcript, Progress, Body Language CV, Input */}
        <div className="lg:col-span-4 flex flex-col gap-4 min-w-0">
          {/* Progress + Timer + Answer Status */}
          <div className="glass-card rounded-2xl p-4 space-y-3 border border-white/10">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#C8FF32]">
                Turn {currentQNum} / {totalQ}
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[#9CA3AF]">
                <Clock className="w-3.5 h-3.5 text-[#C8FF32]" />
                {formatTime(elapsed)} / {String(isSimulationMode ? simConfig.target_duration_minutes || 15 : session?.target_duration_minutes || 15).padStart(2, "0")}:00
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/[0.08] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#C8FF32] via-[#A9EA1A] to-[#9D8CFF] transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#9CA3AF]">
                Student Status:{" "}
                <strong className="text-white">
                  {isSubmittingRef.current
                    ? "Evaluating..."
                    : isVadSpeech
                    ? "Speaking..."
                    : isMicOn
                    ? "Listening Ready"
                    : "Manual / Text"}
                </strong>
              </span>
              {silenceProgress > 0.05 && (
                <span className="text-[#C8FF32] font-mono">
                  Auto-send {Math.round((1 - silenceProgress) * 1.9 * 10) / 10}s
                </span>
              )}
            </div>
          </div>

          {/* Live Camera MediaPipe FaceLandmarker Presence Coaching */}
          <div className="glass-card rounded-2xl p-3.5 border border-white/10 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold uppercase tracking-wider text-[#C8FF32] flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5" />
                Presence Coaching (Local)
              </span>
              <span
                className={`font-mono px-2 py-0.5 rounded-full text-[10px] ${
                  visualMetrics.status === "ready"
                    ? "bg-[#82F7D8]/15 text-[#82F7D8] border border-[#82F7D8]/35"
                    : visualMetrics.status === "no_face" || visualMetrics.status === "unavailable" || cameraErr
                    ? "bg-[#FDA4AF]/15 text-[#FDA4AF] border border-[#FDA4AF]/35"
                    : "bg-white/[0.04] text-[#B4BCC9]"
                }`}
              >
                {cameraErr
                  ? "PERMISSION DENIED"
                  : !cameraOn
                  ? "CAMERA OFF"
                  : visualMetrics.status === "loading"
                  ? "LOADING MODEL"
                  : visualMetrics.status === "unavailable"
                  ? "UNAVAILABLE"
                  : visualMetrics.status === "no_face"
                  ? "NO FACE"
                  : visualMetrics.overallVisualScore !== null
                  ? `${visualMetrics.overallVisualScore}/100 LIVE`
                  : "MEASURING"}
              </span>
            </div>

            {cameraErr ? (
              <p className="text-[11px] text-[#FDA4AF] leading-relaxed">
                {cameraErr} Your mock interview continues normally without a camera.
              </p>
            ) : cameraOn && visualMetrics.status === "unavailable" ? (
              <p className="text-[11px] text-[#FDA4AF] leading-relaxed">
                Face tracking unavailable on this browser/device. Interview continues without camera scoring.
              </p>
            ) : cameraOn ? (
              <div className="space-y-2 text-[11px]">
                <div className="grid grid-cols-2 gap-2">
                  {[
                    ["Eye Line (35%)", visualMetrics.eyeAlignment, visualMetrics.eyeLabel, "text-[#C8FF32]"],
                    ["Lighting (20%)", visualMetrics.lightingClarity, visualMetrics.lightingLabel, "text-white"],
                    ["Framing (20%)", visualMetrics.framingPresence, visualMetrics.framingLabel, "text-white"],
                    ["Head Posture (25%)", visualMetrics.postureStability, visualMetrics.postureLabel, "text-[#82F7D8]"],
                  ].map(([title, scoreVal, labelVal, colorCls]) => (
                    <div key={title} className="rounded-lg bg-white/[0.04] px-2.5 py-1.5">
                      <span className="text-[#B4BCC9] block text-[10px]">{title}</span>
                      <strong className={`${colorCls} block`}>
                        {scoreVal === null ? labelVal || "Measuring" : `${scoreVal}% · ${labelVal}`}
                      </strong>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={calibrateEyeLine}
                    disabled={visualMetrics.status !== "ready" || visualMetrics.calibrationState === "calibrating"}
                    className="btn-secondary text-[11px] px-3 py-1.5 min-h-[36px] border-[#9D8CFF]/45 text-[#B9ADFF]"
                  >
                    {visualMetrics.calibrationState === "calibrating"
                      ? "Calibrating (2s)..."
                      : visualMetrics.calibrationState === "calibrated"
                      ? "Recalibrate eye line"
                      : "Calibrate eye line"}
                  </button>
                  <span className="text-[10px] font-mono text-[#B4BCC9]">
                    {visualMetrics.calibrationState === "calibrated"
                      ? "Calibrated"
                      : visualMetrics.calibrationState === "rejected"
                      ? "Hold still & retry"
                      : visualMetrics.delegate
                      ? `MediaPipe ${visualMetrics.delegate}`
                      : "On-device"}
                  </span>
                </div>

                {visualMetrics.calibrationMessage && (
                  <p className="text-[10px] text-[#B9ADFF] leading-snug">
                    {visualMetrics.calibrationMessage}
                  </p>
                )}

                <p className="text-[10px] text-[#D5DAE3] leading-relaxed">
                  <strong className="text-[#C8FF32]">Coaching Tip:</strong> {visualMetrics.liveTip}
                </p>
                <p className="text-[10px] text-[#B4BCC9] leading-snug">
                  Analyzed on your device (never uploaded or saved). Head-only posture coaching hints — not personality judgement.
                </p>
              </div>
            ) : (
              <p className="text-[11px] text-[#B4BCC9] leading-relaxed">
                Optional: Enable Camera in the bottom bar for browser-local MediaPipe coaching (frames stay strictly on your device; interview works cleanly without a camera).
              </p>
            )}
          </div>

          {/* Current Question Card */}
          <div className="glass-card rounded-2xl p-4 border border-[#9D8CFF]/35 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#C8FF32] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#C8FF32]" />
                Current Question
              </span>
              {latestInterviewerMsg && ttsSupported && (
                <button
                  type="button"
                  onClick={() => speak(latestInterviewerMsg.text)}
                  className="text-[11px] text-[#C8FF32] hover:underline inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" /> Replay
                </button>
              )}
            </div>
            <p className="text-sm font-medium text-white leading-relaxed">
              {latestInterviewerMsg?.text || "Initializing interviewer..."}
            </p>
          </div>

          {/* Conversation Transcript */}
          <div className="glass-card rounded-2xl p-4 flex-1 flex flex-col min-h-[220px] max-h-[300px] border border-white/10">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#9CA3AF]">
                Live Transcript
              </span>
              {isSimulationMode && (
                <button
                  type="button"
                  onClick={replaySimulation}
                  className="text-[11px] text-[#C8FF32] hover:underline"
                >
                  Reset Demo
                </button>
              )}
            </div>
            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 text-xs">
              {transcript.map((item) => (
                <div
                  key={item.id}
                  className={`p-3 rounded-xl ${
                    item.speaker === "interviewer"
                      ? "bg-[#C8FF32]/10 border border-[#C8FF32]/30 text-white"
                      : "bg-white/[0.04] border border-white/10 text-white ml-4"
                  }`}
                >
                  <p className={`text-[10px] font-bold uppercase tracking-wider mb-0.5 ${item.speaker === "interviewer" ? "text-[#C8FF32]" : "text-[#C8FF32]"}`}>
                    {item.speaker === "interviewer"
                      ? (item.speaker_profile_id
                          ? resolveInterviewerProfile(item.speaker_profile_id).name
                          : profileMeta.name)
                      : "You"}
                  </p>
                  <p className="leading-relaxed">{item.text}</p>
                </div>
              ))}
              {interimText && (
                <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 ml-4 italic">
                  {interimText}...
                </div>
              )}
              <div ref={transcriptEndRef} />
            </div>
          </div>

          {/* Manual & Text Fallback Entry */}
          {!simDone ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                resetDraftBuffer();
                handleSubmitText(draftAnswer, answerMode);
              }}
              className="glass-card rounded-2xl p-4 space-y-2.5 border border-white/10"
            >
              {sttError && (
                <p className="text-[11px] text-amber-300 bg-amber-500/15 px-2.5 py-1.5 rounded-lg">
                  {sttError}
                </p>
              )}
              <textarea
                rows={3}
                value={draftAnswer}
                onChange={(e) => {
                  setAnswerMode("text");
                  setDraftAnswer(e.target.value);
                }}
                placeholder="Speak into your microphone (hands-free) or type your answer here..."
                className="input-field text-xs resize-none"
              />
              <div className="flex items-center justify-between gap-2">
                {isSimulationMode ? (
                  <button
                    type="button"
                    onClick={() => setDraftAnswer(simSampleInput)}
                    className="btn-secondary text-[11px] px-3 py-1.5"
                  >
                    <Wand2 className="w-3 h-3 text-[#C8FF32]" /> Sample Answer
                  </button>
                ) : (
                  <span className="text-[11px] text-[#9CA3AF]">
                    {sttSupported ? "Voice + Text Ready" : "Text Mode Ready"}
                  </span>
                )}
                <button
                  type="submit"
                  disabled={draftAnswer.trim().length < 2 || interviewState === "processing" || interviewState === "thinking"}
                  className="btn-primary text-xs px-4 py-2"
                >
                  {interviewState === "processing" || interviewState === "thinking" ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Thinking...
                    </>
                  ) : (
                    <>
                      Send Answer <Send className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : (
            <div className="glass-card rounded-2xl p-5 border border-emerald-600/35 space-y-3">
              <p className="text-sm font-bold text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                Simulation Complete
              </p>
              <p className="text-xs text-[#9CA3AF]">
                In a live LLM session, you transition automatically to your downloadable PDF Performance Report.
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={replaySimulation} className="btn-secondary text-xs">
                  <RotateCcw className="w-3.5 h-3.5" /> Replay Demo
                </button>
                <Link to="/reports/demo" className="btn-primary text-xs">
                  View Demo Evaluation Report
                </Link>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* End Interview Confirmation Modal (Section 9) */}
      {showEndConfirm && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-card rounded-3xl p-6 max-w-sm w-full space-y-4 border border-white/10">
            <h3 className="text-lg font-bold text-white">End Interview Session?</h3>
            {!isSimulationMode && evaluations.length === 0 ? (
              <p className="text-xs text-[#FDA4AF] leading-relaxed">
                You haven&apos;t submitted an answer to Question 1 yet. Submit at least one voice or
                text answer first to generate your AI Performance Report &amp; Phone QR PDF, or exit
                this session cleanly.
              </p>
            ) : (
              <p className="text-xs text-[#9CA3AF] leading-relaxed">
                The interviewer will deliver a closing remark and prepare your evaluation report
                with Phone QR PDF &amp; automatic email dispatch. Are you ready to finish?
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowEndConfirm(false)}
                className="btn-secondary text-xs px-4 py-2"
              >
                Continue Interview
              </button>
              {!isSimulationMode && evaluations.length === 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowEndConfirm(false);
                    stopMic();
                    stopSpeaking();
                    stopCamera();
                    navigate("/interview/setup");
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-rose-500 text-white hover:bg-rose-600 transition-colors"
                >
                  <PhoneOff className="w-3.5 h-3.5" />
                  Exit Without Report
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleEndInterview}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-rose-500 text-white hover:bg-rose-600 transition-colors"
                >
                  <PhoneOff className="w-3.5 h-3.5" />
                  Confirm &amp; Generate Report
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Studio Settings Drawer (Device selection, Profile swap in Sim, VAD/Barge-In controls) */}
      {showSettings && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-card rounded-3xl p-6 max-w-md w-full space-y-4 border border-white/10">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Interview Studio Settings</h3>
              <button type="button" onClick={() => setShowSettings(false)} className="text-[#9CA3AF] hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {isSimulationMode && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-[#9CA3AF] block mb-1">Interviewer Avatar</label>
                  <select
                    value={profileId}
                    onChange={(e) => setProfileId(e.target.value)}
                    className="input-field text-xs"
                  >
                    {Object.values(PROFILE_CATALOG).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.id})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-[#9CA3AF] block mb-1">Personality</label>
                  <select
                    value={personalityId}
                    onChange={(e) => setPersonalityId(e.target.value)}
                    className="input-field text-xs"
                  >
                    <option value="hr">HR Interviewer</option>
                    <option value="technical">Technical</option>
                    <option value="strict">Strict</option>
                    <option value="friendly">Friendly</option>
                  </select>
                </div>
              </div>
            )}

            <div>
              <label className="text-xs text-[#9CA3AF] block mb-1">Microphone Device</label>
              <select
                value={selectedMicId}
                onChange={(e) => setSelectedMicId(e.target.value)}
                className="input-field text-xs"
              >
                <option value="">System Default Microphone</option>
                {devices.audioInputs.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Microphone ${i + 1}`}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs text-[#9CA3AF] block mb-1">Camera Device</label>
              <select
                value={selectedCamId}
                onChange={(e) => setSelectedCamId(e.target.value)}
                className="input-field text-xs"
              >
                <option value="">System Default Camera</option>
                {devices.videoInputs.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Camera ${i + 1}`}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2 text-xs">
              <label className="flex items-center justify-between p-3 rounded-xl bg-white/[0.04] border border-white/10">
                <span>Hands-Free Auto-Send (1.9s silence)</span>
                <input
                  type="checkbox"
                  checked={handsFree}
                  onChange={(e) => setHandsFree(e.target.checked)}
                  className="accent-[#C8FF32] w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-xl bg-white/[0.04] border border-white/10">
                <span>Allow Barge-In Interruption</span>
                <input
                  type="checkbox"
                  checked={bargeInEnabled}
                  onChange={(e) => setBargeInEnabled(e.target.checked)}
                  className="accent-[#C8FF32] w-4 h-4"
                />
              </label>
              <div>
                <label className="text-xs text-[#9CA3AF] block mb-1">Voice Accent</label>
                <select
                  value={voiceLocale}
                  onChange={(e) => setVoiceLocale(e.target.value)}
                  className="input-field text-xs mb-2"
                >
                  <option value="en-IN">Indian English (en-IN)</option>
                  <option value="en-US">US English (en-US)</option>
                  <option value="en-GB">UK English (en-GB)</option>
                </select>
                <label className="block mb-1 text-[#9CA3AF]">Voice Speed ({ttsRate}x)</label>
                <input
                  type="range"
                  min="0.85"
                  max="1.25"
                  step="0.05"
                  value={ttsRate}
                  onChange={(e) => setTtsRate(Number(e.target.value))}
                  className="w-full accent-[#C8FF32]"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Optional Non-Intrusive Feedback Panel (Section 13) */}
      {showEvalPanel && (
        <div className="fixed inset-y-0 right-0 z-50 w-full max-w-md bg-[#11141A] text-white border-l-2 border-[#C8FF32] p-6 overflow-y-auto space-y-4 shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <h3 className="text-base font-bold text-white">Optional Evaluation Notes</h3>
            <button type="button" onClick={() => setShowEvalPanel(false)} className="text-[#9CA3AF] hover:text-white">
              <X className="w-5 h-5" />
            </button>
          </div>
          {evaluations.length === 0 ? (
            <p className="text-xs text-[#9CA3AF]">
              Scores are tracked silently to keep the live interview natural. Evaluated turns appear here if you wish to inspect them.
            </p>
          ) : (
            evaluations.map((ev, idx) => (
              <div key={idx} className="rounded-xl bg-white/[0.04] border border-white/10 p-4 space-y-2 text-xs">
                <div className="flex justify-between font-bold text-white">
                  <span>
                    Turn {ev.turn_number || idx + 1}
                    {ev.interviewer_emotion ? (
                      <span className="ml-2 text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-white/[0.08] text-[#C8FF32]">
                        {ev.interviewer_emotion}
                      </span>
                    ) : null}
                  </span>
                  <span className={(ev.weighted_score || 0) < 55 ? "text-rose-300" : "text-[#C8FF32]"}>
                    {Math.round(ev.weighted_score || 0)}/100
                  </span>
                </div>
                <p className="text-[#9CA3AF]">{ev.explanation}</p>
                {Array.isArray(ev.incorrect_info) && ev.incorrect_info.length > 0 && (
                  <p className="text-rose-300 bg-rose-500/15 border border-rose-400/35 rounded-lg px-2.5 py-1.5">
                    Correction flagged: {ev.incorrect_info.join("; ")}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
