import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { ArrowRight, RotateCcw, X } from "lucide-react";

const SCENE_DURATIONS = {
  1: 2300,
  2: 2900,
  3: 2300,
};

const SCENE_BG = {
  1: "#82F7D8", // Mint
  2: "#090B0E", // Ink
  3: "#FFFFFF", // White
  4: "#C8FF32", // Lime
};

const MARQUEE_ITEMS = [
  "Mock interviews",
  "Resume check",
  "Coding rounds",
  "Voice practice",
  "7-day glow-up plan",
  "Company prep",
];

function MascotBlob({ scene, pupilOffset, reducedMotion }) {
  const isNervous = scene === 1 || scene === 2;
  const isGrinning = scene === 3;
  const isFinale = scene === 4;

  return (
    <motion.div
      aria-hidden="true"
      animate={
        isNervous && !reducedMotion
          ? {
              x: [-2.5, 2.5, -2, 2, 0],
              y: [0, -2, 1, -1.5, 0],
            }
          : { x: 0, y: 0 }
      }
      transition={
        isNervous && !reducedMotion
          ? { duration: 0.36, repeat: Infinity, ease: "easeInOut" }
          : { duration: 0.4 }
      }
      className="relative w-36 sm:w-44 h-36 sm:h-44 mx-auto pointer-events-none select-none"
    >
      <svg viewBox="0 0 220 210" className="w-full h-full overflow-visible">
        <defs>
          <linearGradient id="blobGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#9D8CFF" />
            <stop offset="72%" stopColor="#9D8CFF" />
            <stop offset="100%" stopColor="#7B68E8" />
          </linearGradient>
        </defs>

        {/* Waving hand in Finale */}
        {isFinale && (
          <motion.g
            initial={reducedMotion ? false : { rotate: 0, opacity: 0, scale: 0.6 }}
            animate={
              reducedMotion
                ? { rotate: 0, opacity: 1, scale: 1 }
                : { rotate: [0, -18, 12, -16, 0], opacity: 1, scale: 1 }
            }
            transition={{
              rotate: { duration: 1.5, repeat: Infinity, ease: "easeInOut" },
              opacity: { duration: 0.25 },
              scale: { type: "spring", stiffness: 260, damping: 16 },
            }}
            style={{ originX: "184px", originY: "132px" }}
          >
            <ellipse cx="195" cy="96" rx="16" ry="20" fill="#9D8CFF" />
            <ellipse cx="195" cy="106" rx="12" ry="10" fill="#7B68E8" opacity="0.45" />
          </motion.g>
        )}

        {/* Violet blob body */}
        <path
          d="M 32 210 C 26 118 46 36 110 34 C 174 36 194 118 188 210 Z"
          fill="url(#blobGrad)"
        />
        {/* Subtle left shadow ridge */}
        <path
          d="M 36 210 C 38 145 50 96 64 78 C 52 122 50 165 50 210 Z"
          fill="#7B68E8"
          opacity="0.5"
        />

        {/* Sweat drops in scenes 1 & 2 */}
        {isNervous && (
          <motion.g
            animate={reducedMotion ? {} : { y: [0, 8, 0], opacity: [0.95, 0.55, 0.95] }}
            transition={{ duration: 0.85, repeat: Infinity }}
          >
            <path d="M 164 56 C 170 67 167 74 162 74 C 157 74 155 67 164 56 Z" fill="#82F7D8" />
            <path d="M 54 68 C 49 78 51 84 56 84 C 60 84 62 78 54 68 Z" fill="#82F7D8" />
          </motion.g>
        )}

        {/* Big Eyes */}
        <circle cx="84" cy="96" r="19" fill="#FFFFFF" />
        <circle cx="136" cy="96" r="19" fill="#FFFFFF" />
        <circle cx={84 + pupilOffset.x} cy={96 + pupilOffset.y} r="9" fill="#090B0E" />
        <circle cx={136 + pupilOffset.x} cy={96 + pupilOffset.y} r="9" fill="#090B0E" />
        <circle cx={87 + pupilOffset.x * 0.8} cy={92 + pupilOffset.y * 0.8} r="3" fill="#FFFFFF" />
        <circle cx={139 + pupilOffset.x * 0.8} cy={92 + pupilOffset.y * 0.8} r="3" fill="#FFFFFF" />

        {/* Falling Sunglasses in Finale */}
        {isFinale && (
          <motion.g
            initial={reducedMotion ? { y: 0, opacity: 1 } : { y: -62, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ type: "spring", stiffness: 280, damping: 14, delay: 0.35 }}
          >
            <rect x="57" y="79" width="48" height="28" rx="9" fill="#090B0E" />
            <rect x="115" y="79" width="48" height="28" rx="9" fill="#090B0E" />
            <rect x="103" y="88" width="14" height="5" rx="2" fill="#090B0E" />
            <line x1="65" y1="86" x2="77" y2="86" stroke="#C8FF32" strokeWidth="2.5" strokeLinecap="round" />
            <line x1="123" y1="86" x2="135" y2="86" stroke="#C8FF32" strokeWidth="2.5" strokeLinecap="round" />
          </motion.g>
        )}

        {/* Mouth expressions */}
        {isNervous && (
          <motion.path
            d="M 88 134 Q 98 127 110 134 Q 122 141 132 134"
            fill="none"
            stroke="#090B0E"
            strokeWidth="4.5"
            strokeLinecap="round"
            animate={
              reducedMotion
                ? {}
                : {
                    d: [
                      "M 88 134 Q 98 127 110 134 Q 122 141 132 134",
                      "M 88 135 Q 98 141 110 133 Q 122 127 132 135",
                      "M 88 134 Q 98 127 110 134 Q 122 141 132 134",
                    ],
                  }
            }
            transition={{ duration: 0.45, repeat: Infinity }}
          />
        )}
        {(isGrinning || isFinale) && (
          <path
            d="M 88 129 Q 110 148 132 129"
            fill="none"
            stroke="#090B0E"
            strokeWidth="5"
            strokeLinecap="round"
          />
        )}

        {/* Crisp white shirt collar + black tie */}
        <polygon points="82,158 110,176 92,188 74,170" fill="#FFFFFF" />
        <polygon points="138,158 110,176 128,188 146,170" fill="#FFFFFF" />
        <polygon points="103,174 117,174 121,210 99,210" fill="#090B0E" />
        <circle cx="110" cy="175" r="7" fill="#090B0E" />
      </svg>
    </motion.div>
  );
}

export default function GenZIntroOverlay({ onFinaleSettled, onComplete }) {
  const prefersReducedMotion = useReducedMotion();
  const [scene, setScene] = useState(() => (prefersReducedMotion ? 4 : 1));
  const [exiting, setExiting] = useState(false);
  const [pupilOffset, setPupilOffset] = useState({ x: 0, y: 0 });
  const containerRef = useRef(null);
  const settledFiredRef = useRef(false);

  // Sync reduced motion setting if toggled at runtime or initial load
  useEffect(() => {
    if (prefersReducedMotion && scene !== 4) {
      setScene(4);
    }
  }, [prefersReducedMotion, scene]);

  // Lock page scroll while intro is active
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Auto-advance scenes 1 -> 2 -> 3 -> 4 (~7.5s total)
  useEffect(() => {
    if (prefersReducedMotion || exiting || scene >= 4) return undefined;
    const ms = SCENE_DURATIONS[scene] || 2400;
    const timer = setTimeout(() => {
      setScene((s) => (s < 4 ? s + 1 : 4));
    }, ms);
    return () => clearTimeout(timer);
  }, [scene, prefersReducedMotion, exiting]);

  // Notify parent when finale has settled so heavy landing content mounts cleanly behind it
  useEffect(() => {
    if (scene !== 4 || settledFiredRef.current) return undefined;
    const delay = prefersReducedMotion ? 0 : 750;
    const t = setTimeout(() => {
      if (!settledFiredRef.current) {
        settledFiredRef.current = true;
        onFinaleSettled?.();
      }
    }, delay);
    return () => clearTimeout(t);
  }, [scene, prefersReducedMotion, onFinaleSettled]);

  const finishExit = useCallback(() => {
    if (exiting) return;
    if (!settledFiredRef.current) {
      settledFiredRef.current = true;
      onFinaleSettled?.();
    }
    setExiting(true);
    setTimeout(() => {
      onComplete?.();
    }, prefersReducedMotion ? 80 : 480);
  }, [exiting, prefersReducedMotion, onComplete, onFinaleSettled]);

  const advanceOrEnter = useCallback(() => {
    if (exiting) return;
    if (scene < 4) {
      setScene((s) => s + 1);
    } else {
      finishExit();
    }
  }, [exiting, scene, finishExit]);

  const replayIntro = useCallback((e) => {
    e?.stopPropagation?.();
    if (prefersReducedMotion) {
      setScene(4);
      return;
    }
    setScene(1);
  }, [prefersReducedMotion]);

  // Keyboard shortcuts: Enter/Space advance, Escape closes
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        finishExit();
      } else if (e.key === "Enter" || e.key === " ") {
        // Don't hijack Space/Enter if user already focused a button
        if (document.activeElement?.tagName === "BUTTON") return;
        e.preventDefault();
        advanceOrEnter();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [advanceOrEnter, finishExit]);

  const handlePointerMove = (e) => {
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight * 0.72;
    const dx = Math.max(-1, Math.min(1, (e.clientX - cx) / Math.max(240, window.innerWidth * 0.35)));
    const dy = Math.max(-1, Math.min(1, (e.clientY - cy) / Math.max(240, window.innerHeight * 0.35)));
    setPupilOffset({ x: dx * 5.2, y: dy * 4.5 });
  };

  return (
    <motion.div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label="Placement AI animated introduction"
      onPointerMove={handlePointerMove}
      onClick={() => {
        if (scene < 4) advanceOrEnter();
      }}
      initial={{ clipPath: "circle(150% at 50% 82%)" }}
      animate={
        exiting
          ? { clipPath: "circle(0% at 50% 86%)", opacity: prefersReducedMotion ? 0 : 1 }
          : { clipPath: "circle(150% at 50% 82%)", opacity: 1 }
      }
      transition={{ duration: prefersReducedMotion ? 0.08 : 0.48, ease: [0.22, 1, 0.36, 1] }}
      style={{ backgroundColor: SCENE_BG[scene] }}
      className="fixed inset-0 z-50 overflow-hidden flex flex-col justify-between select-none"
    >
      {/* Expanding circle burst behind mascot on each scene change */}
      <AnimatePresence mode="sync">
        <motion.div
          key={`burst-${scene}`}
          aria-hidden="true"
          initial={
            prefersReducedMotion
              ? { scale: 1, opacity: 1 }
              : { scale: 0, opacity: 1 }
          }
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: prefersReducedMotion ? 0.01 : 0.62, ease: [0.22, 1, 0.36, 1] }}
          style={{
            backgroundColor: SCENE_BG[scene],
            transformOrigin: "50% 84%",
          }}
          className="absolute inset-0 pointer-events-none"
        />
      </AnimatePresence>

      {/* Top Skip control (>=44px accessible target) */}
      <div className="relative z-20 flex items-center justify-between px-4 sm:px-8 pt-4">
        <span
          className={`text-[11px] font-mono font-bold uppercase tracking-widest px-3 py-1 rounded-full border ${
            scene === 2
              ? "border-white/20 text-[#D5DAE3] bg-white/5"
              : "border-[#090B0E]/20 text-[#090B0E] bg-[#090B0E]/5"
          }`}
        >
          Scene {scene} / 4
        </span>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            finishExit();
          }}
          aria-label="Skip intro"
          className={`inline-flex items-center gap-1.5 min-h-[44px] min-w-[44px] px-4 rounded-full text-xs font-bold border transition-transform hover:scale-105 ${
            scene === 2
              ? "bg-white/10 text-white border-white/25 hover:bg-white/20"
              : "bg-[#090B0E] text-white border-[#090B0E] hover:opacity-90"
          }`}
        >
          Skip <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Main kinetic typography area */}
      <div className="relative z-20 flex-1 flex flex-col items-center justify-center px-5 sm:px-10 text-center max-w-5xl mx-auto w-full">
        <AnimatePresence mode="wait">
          {scene === 1 && (
            <motion.div
              key="scene-1"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.2 }}
              className="space-y-5 w-full"
            >
              <motion.div
                initial={{ scale: 0.8, y: 12, opacity: 0 }}
                animate={{ scale: 1, y: 0, opacity: 1 }}
                transition={{ type: "spring", stiffness: 320, damping: 18 }}
                className="inline-block bg-[#FFFFFF] text-[#090B0E] px-5 py-2.5 rounded-2xl rounded-bl-sm font-bold text-sm sm:text-base shadow-lg border-2 border-[#090B0E]"
              >
                placement season just dropped
              </motion.div>

              <div className="overflow-hidden py-2">
                <motion.h1
                  initial={{ y: "110%", rotate: -5 }}
                  animate={{ y: "0%", rotate: -2 }}
                  transition={{ type: "spring", stiffness: 260, damping: 17, delay: 0.16 }}
                  className="font-intro font-black uppercase tracking-tight leading-[0.94] text-[#090B0E]"
                  style={{ fontSize: "clamp(2.25rem, 8.6vw, 5.8rem)" }}
                >
                  interview
                  <br />
                  tomorrow?!
                </motion.h1>
              </div>
              <p className="text-xs font-mono uppercase tracking-widest text-[#090B0E]/75">
                Tap anywhere or press Space →
              </p>
            </motion.div>
          )}

          {scene === 2 && (
            <motion.div
              key="scene-2"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.22 }}
              className="space-y-6 w-full"
            >
              <motion.div
                initial={{ y: 16, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ type: "spring", stiffness: 280, damping: 20 }}
                className="inline-block bg-[#FFFFFF] text-[#090B0E] px-5 py-3 rounded-2xl rounded-bl-sm font-bold text-sm sm:text-lg shadow-xl"
              >
                &ldquo;So, tell me about yourself.&rdquo;
              </motion.div>

              <div className="overflow-hidden px-2 py-3">
                <motion.p
                  initial={{ scaleX: 0.72, scaleY: 0.75, opacity: 0 }}
                  animate={{ scaleX: [0.85, 1.04, 1], scaleY: [0.82, 1.06, 1], opacity: 1 }}
                  transition={{ duration: 1.8, ease: [0.22, 1, 0.36, 1] }}
                  className="font-intro font-black lowercase tracking-tight text-[#C8FF32] leading-none"
                  style={{ fontSize: "clamp(2.4rem, 10.5vw, 6.4rem)" }}
                >
                  uhhhhhh
                </motion.p>
              </div>
            </motion.div>
          )}

          {scene === 3 && (
            <motion.div
              key="scene-3"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="space-y-3 w-full"
            >
              <div className="overflow-hidden">
                <motion.p
                  initial={{ y: 40, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ type: "spring", stiffness: 280, damping: 20 }}
                  className="font-intro font-black tracking-tight text-[#090B0E] leading-none"
                  style={{ fontSize: "clamp(2.4rem, 8.8vw, 5.5rem)" }}
                >
                  flop here.
                </motion.p>
              </div>
              <div className="overflow-hidden">
                <motion.p
                  initial={{ y: 40, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ type: "spring", stiffness: 280, damping: 20, delay: 0.55 }}
                  className="font-intro font-black tracking-tight text-[#7B68E8] leading-none"
                  style={{ fontSize: "clamp(2.4rem, 8.8vw, 5.5rem)" }}
                >
                  not there.
                </motion.p>
              </div>
            </motion.div>
          )}

          {scene === 4 && (
            <motion.div
              key="scene-4"
              initial={prefersReducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              className="relative w-full space-y-4 sm:space-y-5 pt-2"
            >
              {/* Draggable Gen Z stickers (safe pointer bounds on mobile & desktop) */}
              <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
                {[
                  {
                    text: "hired era: loading",
                    bg: "bg-[#090B0E] text-[#82F7D8]",
                    rot: -3,
                  },
                  {
                    text: "no cap, just feedback",
                    bg: "bg-[#9D8CFF] text-[#090B0E]",
                    rot: 2,
                  },
                  {
                    text: "drag me around",
                    bg: "bg-[#FFFFFF] text-[#090B0E]",
                    rot: -1.5,
                  },
                ].map((sticker) => (
                  <motion.div
                    key={sticker.text}
                    drag={!prefersReducedMotion}
                    dragConstraints={containerRef}
                    dragElastic={0.18}
                    whileDrag={{ scale: 1.08, cursor: "grabbing" }}
                    onClick={(e) => e.stopPropagation()}
                    style={{ rotate: sticker.rot }}
                    className={`cursor-grab px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-bold border-2 border-[#090B0E] shadow-md ${sticker.bg}`}
                  >
                    {sticker.text}
                  </motion.div>
                ))}
              </div>

              {/* Dropping "PLACEMENT" letters + tilted violet "AI" sticker */}
              <div className="relative inline-flex flex-wrap items-center justify-center gap-[2px] sm:gap-1 px-2">
                {"PLACEMENT".split("").map((ch, idx) => (
                  <motion.span
                    key={idx}
                    initial={prefersReducedMotion ? false : { y: -70, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{
                      type: "spring",
                      stiffness: 340,
                      damping: 15,
                      delay: prefersReducedMotion ? 0 : idx * 0.045,
                    }}
                    className="font-intro font-black text-[#090B0E] leading-none relative inline-block"
                    style={{ fontSize: "clamp(2rem, 8.2vw, 5.1rem)" }}
                  >
                    {ch}
                    {idx === 8 && (
                      <motion.span
                        initial={prefersReducedMotion ? false : { scale: 0, rotate: -22 }}
                        animate={{ scale: 1, rotate: 10 }}
                        transition={{
                          type: "spring",
                          stiffness: 360,
                          damping: 14,
                          delay: prefersReducedMotion ? 0 : 0.48,
                        }}
                        className="absolute -top-3 sm:-top-5 -right-5 sm:-right-8 bg-[#9D8CFF] text-[#090B0E] border-2 border-[#090B0E] rounded-xl px-2 py-0.5 text-sm sm:text-2xl font-intro font-black shadow-lg"
                      >
                        AI
                      </motion.span>
                    )}
                  </motion.span>
                ))}
              </div>

              <p className="text-sm sm:text-base font-bold text-[#090B0E] max-w-md mx-auto leading-snug px-2">
                Your AI interview coach. Get the awkward answers out here, then go get the offer.
              </p>

              <div className="flex items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    finishExit();
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#090B0E] text-[#C8FF32] px-7 py-3.5 min-h-[48px] text-sm sm:text-base font-extrabold shadow-xl hover:scale-[1.03] active:scale-[0.98] transition-transform"
                >
                  Let me in
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={replayIntro}
                  aria-label="Replay intro"
                  title="Replay intro"
                  className="inline-flex items-center justify-center rounded-2xl bg-[#FFFFFF] text-[#090B0E] border-2 border-[#090B0E] min-w-[48px] min-h-[48px] hover:bg-[#9D8CFF] transition-colors"
                >
                  <RotateCcw className="w-5 h-5" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Bottom: SVG Mascot anchored centered above optional Finale Marquee */}
      <div className="relative z-20 w-full flex flex-col items-center">
        <MascotBlob scene={scene} pupilOffset={pupilOffset} reducedMotion={prefersReducedMotion} />

        {scene === 4 && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full overflow-hidden pb-3 pt-1 -mt-2"
          >
            <div className="bg-[#090B0E] text-[#C8FF32] py-2.5 -rotate-1 border-y-2 border-[#090B0E] shadow-xl">
              <motion.div
                animate={prefersReducedMotion ? {} : { x: ["0%", "-50%"] }}
                transition={{ duration: 16, repeat: Infinity, ease: "linear" }}
                className="flex whitespace-nowrap gap-6 font-mono text-xs sm:text-sm font-bold uppercase tracking-wider px-4"
              >
                {[...MARQUEE_ITEMS, ...MARQUEE_ITEMS, ...MARQUEE_ITEMS].map((item, idx) => (
                  <span key={idx} className="inline-flex items-center gap-3">
                    <span>{item}</span>
                    <span className="text-[#9D8CFF]">★</span>
                  </span>
                ))}
              </motion.div>
            </div>
          </div>
        )}
      </div>
    </motion.div>
  );
}
