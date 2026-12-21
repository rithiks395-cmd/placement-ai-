import { useEffect, useState } from "react";
import { ShieldCheck, Sparkles, UserCheck } from "lucide-react";
import HumanInterviewer3D from "./HumanInterviewer3D";
import {
  INTERVIEWER_ACTIVITIES,
  INTERVIEWER_MOODS,
  INTERVIEWER_PROFILES,
  resolveInterviewerProfile,
} from "../../utils/interviewerProfiles";

export default function InterviewerDemoSection() {
  const [profileId, setProfileId] = useState("hr-1");
  const [activity, setActivity] = useState("speaking");
  const [mood, setMood] = useState("friendly");
  const [showLicense, setShowLicense] = useState(false);
  const [demoLip, setDemoLip] = useState({ open: 0, wide: 0, round: 0 });

  const activeProfile = resolveInterviewerProfile(profileId);

  useEffect(() => {
    if (activity !== "speaking") {
      setDemoLip({ open: 0, wide: 0, round: 0 });
      return undefined;
    }
    const iv = setInterval(() => {
      const t = performance.now() * 0.006;
      setDemoLip({
        open: Math.max(0.08, Math.abs(Math.sin(t)) * 0.72),
        wide: Math.max(0, Math.sin(t * 0.7 + 1.1) * 0.45),
        round: Math.max(0, Math.cos(t * 0.85) * 0.38),
      });
    }, 65);
    return () => clearInterval(iv);
  }, [activity]);

  return (
    <section
      id="interviewer-demo"
      className="relative z-10 max-w-7xl mx-auto px-4 sm:px-8 py-20 border-t border-white/[0.08]"
    >
      <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono font-bold uppercase tracking-[0.22em] text-[#C8FF32] flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5" />
            REAL-TIME 3D INTERVIEWER STAGE
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-white mt-2">
            Meet All 5 Interviewers in Three.js
          </h2>
          <p className="text-[#B4BCC9] mt-2 text-sm sm:text-base max-w-2xl">
            Switch between HR, Technical, and Founder-by-the-sea personas, preview real-time
            speaking/listening/thinking states, and test blended facial moods &amp; farewell wave.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowLicense((v) => !v)}
          className="btn-secondary text-xs px-4 py-2 min-h-[44px] border-[#9D8CFF]/45 text-[#B9ADFF]"
        >
          <ShieldCheck className="w-4 h-4 text-[#82F7D8]" />
          {showLicense ? "Hide Rocketbox MIT License" : "Microsoft Rocketbox Credit & License"}
        </button>
      </div>

      {showLicense && (
        <div className="mb-6 rounded-2xl border border-[#9D8CFF]/40 bg-[#11141A] p-5 text-xs text-[#D5DAE3] space-y-2">
          <p className="font-bold text-white">
            Credit: Microsoft Rocketbox Avatar Library (MIT License) —{" "}
            <span className="font-mono text-[#82F7D8]">github.com/microsoft/Microsoft-Rocketbox</span>
          </p>
          <pre className="whitespace-pre-wrap font-mono text-[11px] text-[#B4BCC9] bg-[#0D1016] p-4 rounded-xl border border-white/10 max-h-52 overflow-y-auto">
{`MIT License

Copyright (c) 2020 Microsoft

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`}
          </pre>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* 3D Viewport */}
        <div className="lg:col-span-7 glass-card rounded-3xl overflow-hidden border border-white/15 relative min-h-[390px] sm:min-h-[450px]">
          <HumanInterviewer3D
            profileId={profileId}
            interviewState={activity}
            emotion={mood}
            lipSync={demoLip}
            studentAmplitude={activity === "listening" ? 0.14 : 0}
          />
          <div className="absolute top-4 left-4 right-4 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
            <div className="px-3.5 py-2 rounded-2xl bg-[#0D1016]/90 backdrop-blur-md border border-[#C8FF32]/30">
              <p className="text-xs font-bold text-white">{activeProfile.name}</p>
              <p className="text-[11px] text-[#B4BCC9]">
                {activeProfile.role} · {activeProfile.seasideWindow ? "Seaside Window Studio" : "Executive Office"}
              </p>
            </div>
            <span className="text-[11px] font-mono uppercase px-3 py-1.5 rounded-full bg-[#0D1016]/90 text-[#C8FF32] border border-[#C8FF32]/40">
              {activity} · {mood}
            </span>
          </div>
        </div>

        {/* Interactive Controls */}
        <div className="lg:col-span-5 glass-card rounded-3xl p-5 sm:p-6 space-y-5 flex flex-col justify-between">
          <div className="space-y-5">
            {/* Switch Person (5 profiles) */}
            <div className="space-y-2">
              <p className="text-xs font-mono uppercase tracking-wider text-[#B4BCC9] flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-[#C8FF32]" />
                1. Interviewer Persona (5)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {INTERVIEWER_PROFILES.map((prof) => {
                  const selected = prof.id === activeProfile.id;
                  return (
                    <button
                      key={prof.id}
                      type="button"
                      onClick={() => setProfileId(prof.id)}
                      className={`text-left px-3.5 py-2.5 rounded-xl border text-xs transition-all min-h-[44px] ${
                        selected
                          ? "bg-[#C8FF32] text-[#090B0E] border-[#C8FF32] font-bold shadow-glow"
                          : "bg-[#0D1016] text-[#D5DAE3] border-white/10 hover:border-[#9D8CFF]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span>{prof.name}</span>
                        <span
                          className={`text-[10px] font-mono ${
                            selected ? "text-[#090B0E]/80" : "text-[#9D8CFF]"
                          }`}
                        >
                          {prof.id}
                        </span>
                      </div>
                      <p
                        className={`text-[10px] mt-0.5 truncate ${
                          selected ? "text-[#090B0E]/80" : "text-[#B4BCC9]"
                        }`}
                      >
                        {prof.track}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Switch Activity */}
            <div className="space-y-2">
              <p className="text-xs font-mono uppercase tracking-wider text-[#B4BCC9]">
                2. Activity State
              </p>
              <div className="flex flex-wrap gap-2">
                {INTERVIEWER_ACTIVITIES.map((act) => (
                  <button
                    key={act}
                    type="button"
                    onClick={() => setActivity(act)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold capitalize border transition-all min-h-[44px] ${
                      activity === act
                        ? "bg-[#82F7D8] text-[#090B0E] border-[#82F7D8]"
                        : "bg-[#0D1016] text-[#D5DAE3] border-white/10 hover:border-white/30"
                    }`}
                  >
                    {act}
                  </button>
                ))}
              </div>
            </div>

            {/* Switch Mood */}
            <div className="space-y-2">
              <p className="text-xs font-mono uppercase tracking-wider text-[#B4BCC9]">
                3. Blended Facial Mood
              </p>
              <div className="flex flex-wrap gap-2">
                {INTERVIEWER_MOODS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMood(m)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold capitalize border transition-all min-h-[44px] ${
                      mood === m
                        ? "bg-[#9D8CFF] text-[#090B0E] border-[#9D8CFF]"
                        : "bg-[#0D1016] text-[#D5DAE3] border-white/10 hover:border-white/30"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <p className="text-[11px] text-[#B4BCC9] border-t border-white/10 pt-3 leading-relaxed">
            Powered by Microsoft Rocketbox GLB avatars (MIT) · Head-and-shoulders framing, blink
            micro-glances, listening nods, thinking look-away, speech blendshape lip-sync &amp;
            farewell raised-hand wave.
          </p>
        </div>
      </div>
    </section>
  );
}
