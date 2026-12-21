import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  BarChart3,
  Brain,
  CheckCircle2,
  Compass,
  Cpu,
  FileSearch,
  GraduationCap,
  Mic,
  Play,
  ShieldCheck,
  Target,
  Waves,
} from "lucide-react";
import { Link } from "../utils/router";
import { useAuth } from "../context/AuthContext";
import BrandLogo from "../components/ui/BrandLogo";
import AIOrb3D from "../components/interview/AIOrb3D";
import GenZIntroOverlay from "../components/landing/GenZIntroOverlay";
import InterviewerDemoSection from "../components/interview/InterviewerDemoSection";
import LiveSimulationShowcase from "../components/landing/LiveSimulationShowcase";

const FEATURE_CARDS = [
  {
    icon: FileSearch,
    title: "Resume Intelligence",
    desc: "Real PDF & DOCX parsing extracts projects, stacks, and generates tailored deep-dive questions.",
    tag: "PyMuPDF + LLM",
  },
  {
    icon: Brain,
    title: "Live AI Interviews",
    desc: "Adaptive HR, Technical, Behavioural, and Coding sessions that probe deeper based on your answers.",
    tag: "Adaptive Context",
  },
  {
    icon: Mic,
    title: "Voice Conversations",
    desc: "Speak naturally with real-time browser speech transcription, waveform telemetry, and AI voice replies.",
    tag: "Web Speech + TTS",
  },
  {
    icon: Cpu,
    title: "Technical Evaluation",
    desc: "Precision scoring across Accuracy (35%), Relevance (25%), Completeness (20%), Clarity & Logic.",
    tag: "5-Metric Rubric",
  },
  {
    icon: BarChart3,
    title: "Performance Analytics",
    desc: "Interactive radar graphs, skill-gap heatmaps, sample improved answers, and PDF reports.",
    tag: "Recharts + PDF",
  },
  {
    icon: Target,
    title: "Personalised Learning",
    desc: "Automated 7-day improvement roadmaps with daily checklists and company-specific prep.",
    tag: "AI Coach",
  },
];

const WORKFLOW_STEPS = [
  {
    num: "01",
    title: "Upload Resume & Target Role",
    desc: "Upload your PDF/DOCX resume, choose from 10+ engineering tracks or add a custom JD & target company.",
  },
  {
    num: "02",
    title: "Enter Live AI Interview Room",
    desc: "Interact via voice or text with our 3D AI interviewer as difficulty adapts dynamically to every response.",
  },
  {
    num: "03",
    title: "Receive Precision Breakdown",
    desc: "Inspect missing concepts, factual corrections, ideal answers, and download your executive PDF report.",
  },
  {
    num: "04",
    title: "Execute Your 7-Day Plan",
    desc: "Close skill gaps with AI-curated daily drills, sandboxed coding practice, and company-pattern prep.",
  },
];

export default function LandingPage() {
  const { user } = useAuth();
  const hasSectionHash =
    typeof window !== "undefined" && Boolean(window.location.hash && window.location.hash.length > 1);
  const [entered, setEntered] = useState(
    () => hasSectionHash || sessionStorage.getItem("genz_intro_entered") === "1"
  );
  const [mountLanding, setMountLanding] = useState(() => entered);
  const behindRef = useRef(null);

  useEffect(() => {
    if (behindRef.current) {
      behindRef.current.inert = !entered;
    }
    if (entered && mountLanding && window.location.hash) {
      const target = document.querySelector(window.location.hash);
      if (target) target.scrollIntoView({ behavior: "smooth" });
    }
  }, [entered, mountLanding]);

  const handleEntered = () => {
    sessionStorage.setItem("genz_intro_entered", "1");
    setMountLanding(true);
    setEntered(true);
  };

  const replayIntro = () => {
    sessionStorage.removeItem("genz_intro_entered");
    setEntered(false);
  };

  return (
    <div className="min-h-screen bg-[#090B0E] text-white relative overflow-x-clip">
      {!entered && (
        <GenZIntroOverlay
          onFinaleSettled={() => setMountLanding(true)}
          onComplete={handleEntered}
        />
      )}

      {mountLanding && (
        <div ref={behindRef} aria-hidden={!entered}>

      {/* Subtle architectural grid & ambient lime/violet aura animations */}
      <div className="fixed inset-0 cyber-grid opacity-80 pointer-events-none" />
      <motion.div
        animate={{ opacity: [0.45, 0.72, 0.45], scale: [1, 1.07, 1] }}
        transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
        className="fixed -top-48 -left-40 w-[560px] h-[560px] rounded-full bg-[#C8FF32]/10 blur-[150px] pointer-events-none"
      />
      <motion.div
        animate={{ opacity: [0.4, 0.65, 0.4], scale: [1.05, 0.96, 1.05] }}
        transition={{ duration: 10, repeat: Infinity, ease: "easeInOut" }}
        className="fixed top-1/4 -right-40 w-[560px] h-[560px] rounded-full bg-[#9D8CFF]/12 blur-[150px] pointer-events-none"
      />

      {/* Navigation Bar */}
      <motion.header
        initial={{ y: -24, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.45, delay: 0.08 }}
        className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#090B0E]/82 backdrop-blur-xl"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-18 py-3.5 flex items-center justify-between gap-4">
          <Link to="/">
            <BrandLogo />
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#9CA3AF]">
            <a href="#home" className="hover:text-white transition-colors">
              Home
            </a>
            <a href="#features" className="hover:text-white transition-colors">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-white transition-colors">
              How It Works
            </a>
            <a href="#for-colleges" className="hover:text-white transition-colors">
              For Colleges
            </a>
            <Link to="/pitch" className="text-[#C8FF32] font-semibold hover:text-white transition-colors">
              Judge Pitch (EN/Tanglish)
            </Link>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={replayIntro}
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full border border-white/15 bg-white/[0.04] text-[#C8FF32] hover:bg-[#C8FF32] hover:text-[#090B0E] hover:border-[#C8FF32] transition-all"
            >
              <Compass className="w-3.5 h-3.5" />
              Replay Intro
            </button>
            {user ? (
              <Link to="/dashboard" className="btn-primary text-xs sm:text-sm px-4 py-2">
                Open Dashboard
                <ArrowRight className="w-4 h-4" />
              </Link>
            ) : (
              <>
                <Link to="/login" className="btn-secondary text-xs sm:text-sm px-4 py-2">
                  Login
                </Link>
                <Link to="/register" className="btn-primary text-xs sm:text-sm px-4 py-2">
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </motion.header>

      {/* Hero Section */}
      <section id="home" className="relative z-10 max-w-7xl mx-auto px-4 sm:px-8 pt-14 pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-7 space-y-7"
          >
            <div className="inline-flex items-center gap-2.5 px-4 py-1.5 rounded-full border border-[#C8FF32]/30 bg-[#121710]/90 text-xs font-mono font-semibold tracking-wider text-[#C8FF32]">
              <span className="relative w-2 h-2 rounded-full bg-[#C8FF32] pulse-ring" />
              ROLE-SPECIFIC AI INTERVIEW PRACTICE
            </div>

            <h1 className="font-display text-4xl sm:text-6xl font-extrabold tracking-tight leading-[1.03] text-white">
              Interview prep <br className="hidden sm:block" />
              that actually{" "}
              <span className="text-gradient-accent">adapts.</span>
            </h1>

            <p className="text-base sm:text-lg text-[#9CA3AF] max-w-2xl leading-relaxed">
              Answer role-specific questions with a photorealistic 3D human interviewer, get instant
              5-axis rubric feedback &amp; body-language analytics, and master every placement round.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <Link
                to={user ? "/interview/setup" : "/register"}
                className="btn-primary px-7 py-3.5 text-base group"
              >
                <Play className="w-4 h-4 fill-current transition-transform group-hover:scale-110" />
                Start a session
              </Link>
              <a href="#live-simulation" className="btn-secondary px-6 py-3.5 text-base">
                See how it works
                <ArrowRight className="w-4 h-4" />
              </a>
            </div>

            {/* PrepLoop-style Animated Checkmark Strip */}
            <div className="grid grid-cols-3 gap-4 pt-4 max-w-lg">
              {[
                { val: "5-Axis", sub: "Weighted AI Rubric" },
                { val: "10+ Roles", sub: "& Custom JD Engine" },
                { val: "Runs Live", sub: "Voice + Camera CV" },
              ].map((stat, idx) => (
                <motion.div
                  key={stat.val}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.2 + idx * 0.08 }}
                  whileHover={{ y: -3 }}
                  className="glass-card-hover rounded-2xl p-3.5"
                >
                  <CheckCircle2 className="w-5 h-5 text-[#C8FF32] mb-1.5" />
                  <p className="text-lg sm:text-xl font-extrabold text-white">{stat.val}</p>
                  <p className="text-[11px] text-[#9CA3AF] mt-0.5">{stat.sub}</p>
                </motion.div>
              ))}
            </div>
          </motion.div>

          {/* Right-side Futuristic 3D AI Interviewer Visual */}
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.65, delay: 0.15 }}
            className="lg:col-span-5 relative animate-float-slow"
          >
            <div className="glass-card rounded-3xl p-6 relative overflow-hidden border border-[#C8FF32]/25 shadow-glow">
              <div className="flex items-center justify-between text-xs text-[#9CA3AF] mb-2">
                <span className="inline-flex items-center gap-1.5 text-[#C8FF32] font-semibold">
                  <span className="w-2 h-2 rounded-full bg-[#C8FF32] animate-pulse" />
                  LIVE NEURAL INTERVIEWER
                </span>
                <span className="font-mono text-[#9D8CFF]">v2.5 ADAPTIVE</span>
              </div>

              <AIOrb3D state="speaking" amplitude={0.22} size={310} />

              {/* Floating Telemetry Preview Cards */}
              <div className="grid grid-cols-2 gap-3 mt-2">
                <div className="rounded-xl bg-[#0D1016]/90 border border-white/10 p-3">
                  <p className="text-[11px] text-[#9CA3AF]">Technical Accuracy</p>
                  <p className="text-lg font-bold text-white mt-0.5">35% Weight</p>
                  <div className="h-1.5 rounded-full bg-white/10 mt-2 overflow-hidden">
                    <motion.div
                      initial={{ width: "20%" }}
                      animate={{ width: "84%" }}
                      transition={{ duration: 1.4, ease: "easeOut" }}
                      className="h-full bg-gradient-to-r from-[#C8FF32] to-[#9D8CFF] rounded-full"
                    />
                  </div>
                </div>
                <div className="rounded-xl bg-[#0D1016]/90 border border-[#C8FF32]/25 p-3">
                  <p className="text-[11px] text-[#9CA3AF]">Adaptive Difficulty</p>
                  <p className="text-lg font-bold text-[#C8FF32] mt-0.5">Real-Time</p>
                  <div className="flex items-end gap-1 h-4 mt-2">
                    {[35, 65, 50, 88, 72, 95, 60].map((h, idx) => (
                      <motion.span
                        key={idx}
                        animate={{ scaleY: [0.65, 1.05, 0.75] }}
                        transition={{ duration: 1.3 + idx * 0.14, repeat: Infinity, ease: "easeInOut" }}
                        style={{ height: `${h}%`, transformOrigin: "bottom" }}
                        className={`flex-1 rounded-sm ${idx % 2 === 0 ? "bg-[#C8FF32]" : "bg-[#9D8CFF]"}`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Feature Preview Grid */}
      <section id="features" className="relative z-10 max-w-7xl mx-auto px-4 sm:px-8 py-20 border-t border-white/[0.08]">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <p className="text-xs font-mono font-bold uppercase tracking-[0.22em] text-[#C8FF32]">
            Platform Intelligence
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-white mt-2">
            Engineered Like an Enterprise AI Lab
          </h2>
          <p className="text-[#9CA3AF] mt-3 text-sm sm:text-base">
            Every workflow connects seamlessly—from PDF/DOCX resume extraction to live voice
            interviews, sandboxed coding, and personalized placement roadmaps.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {FEATURE_CARDS.map((card, i) => {
            const Icon = card.icon;
            return (
              <motion.div
                key={card.title}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.4, delay: i * 0.05 }}
                className="glass-card-hover rounded-2xl p-6 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="p-3 rounded-xl bg-[#C8FF32]/12 border border-[#C8FF32]/30 text-[#C8FF32]">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/10 text-[#9D8CFF]">
                      {card.tag}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-white">{card.title}</h3>
                  <p className="mt-2 text-sm text-[#9CA3AF] leading-relaxed">{card.desc}</p>
                </div>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* Interactive 3D Interviewer Demo & Simulation */}
      <InterviewerDemoSection />

      {/* How It Works */}
      <LiveSimulationShowcase />

      <section id="how-it-works" className="relative z-10 max-w-7xl mx-auto px-4 sm:px-8 py-20 border-t border-white/[0.08]">
        <div className="mb-12">
          <p className="text-xs font-mono font-bold uppercase tracking-[0.22em] text-[#C8FF32]">
            How It Works
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-white mt-2">
            From Resume Upload to Placement Readiness
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {WORKFLOW_STEPS.map((st, idx) => (
            <motion.div
              key={st.num}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.35, delay: idx * 0.08 }}
              className="glass-card-hover rounded-2xl p-6 relative"
            >
              <span className="text-3xl font-extrabold text-gradient-accent font-mono">
                {st.num}
              </span>
              <h3 className="text-base font-bold text-white mt-3">{st.title}</h3>
              <p className="text-sm text-[#9CA3AF] mt-2 leading-relaxed">{st.desc}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* For Colleges */}
      <section id="for-colleges" className="relative z-10 max-w-7xl mx-auto px-4 sm:px-8 py-20 border-t border-white/[0.08]">
        <div className="glass-card rounded-3xl p-8 sm:p-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center border border-[#C8FF32]/25">
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#C8FF32]/15 border border-[#C8FF32]/35 text-xs font-mono font-semibold text-[#C8FF32]">
              <GraduationCap className="w-4 h-4" />
              FOR COLLEGES &amp; TRAINING CELLS
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-white">
              Empower Your Entire Campus Placement Cell
            </h2>
            <p className="text-[#9CA3AF] text-sm sm:text-base leading-relaxed">
              Dedicated Placement Officer and Administrator consoles monitor student participation,
              launch company-specific preparation campaigns, pinpoint department-wide skill gaps,
              and track cohort readiness with strict role-based privacy.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              {[
                "Department skill-gap heatmaps",
                "Targeted placement drive campaigns",
                "Privacy-preserving role access",
                "Audit logs & cohort score reports",
              ].map((pt) => (
                <div key={pt} className="flex items-center gap-2 text-white/90">
                  <CheckCircle2 className="w-4 h-4 text-[#C8FF32] shrink-0" />
                  <span>{pt}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-col gap-4">
            <div className="rounded-2xl bg-[#0D1016]/90 border border-white/10 p-5 space-y-3 text-white">
              <div className="flex items-center gap-2 text-xs text-[#9D8CFF] font-mono font-semibold">
                <ShieldCheck className="w-4 h-4 text-[#C8FF32]" />
                BUILT FOR REAL SECURITY &amp; PRIVACY
              </div>
              <p className="text-sm text-[#9CA3AF]">
                Argon2id password hashing, JWT RBAC, explicit opt-in interview microphone consent,
                sandboxed code execution, and transparent AI provider controls.
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <Link to="/register" className="btn-primary text-sm">
                  Create Campus Account
                </Link>
                <Link to="/login" className="btn-secondary text-sm">
                  Officer / Student Login
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

          <footer className="relative z-10 bg-[#0D1016] border-t border-white/[0.08] py-8 px-4 sm:px-8 text-xs text-[#B4BCC9]">
            <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
              <p>
                PLACEMENT AI — Smart Campus &amp; Education AI Interview Ecosystem · Built for SRIT
                Hackathon
              </p>
              <button
                type="button"
                onClick={replayIntro}
                className="text-[#B9ADFF] underline hover:text-[#C8FF32] font-semibold min-h-[44px] px-2"
              >
                Replay intro
              </button>
            </div>
          </footer>
        </div>
      )}
    </div>
  );
}
