/**
 * Five real-time 3D Microsoft Rocketbox interviewer profiles and shared UI metadata.
 * Legacy profile IDs (`male-hr`, `female-hr`, `male-tech`, `female-tech`) resolve cleanly
 * to the canonical 5 profiles so existing saved sessions remain fully compatible.
 */

export const INTERVIEWER_PROFILES = [
  {
    id: "hr-1",
    legacyIds: ["male-hr"],
    name: "Vikram Menon",
    role: "Senior HR Director",
    track: "HR Round 1",
    personalityDefault: "hr",
    voiceGender: "male",
    environment: "corporate-office",
    seasideWindow: false,
    modelUrl: "/models/hr-1.glb",
    rocketboxRef: "Microsoft Rocketbox — Business Male (Male_Adult_08)",
    description:
      "Warm, structured campus HR director evaluating communication, clarity, and ownership.",
  },
  {
    id: "hr-2",
    legacyIds: ["female-hr"],
    name: "Ananya Iyer",
    role: "Talent Acquisition Lead",
    track: "HR Round 2",
    personalityDefault: "friendly",
    voiceGender: "female",
    environment: "corporate-office",
    seasideWindow: false,
    modelUrl: "/models/hr-2.glb",
    rocketboxRef: "Microsoft Rocketbox — Business Female (Female_Adult_06)",
    description:
      "Empathetic talent partner focusing on behavioural STAR stories and team collaboration.",
  },
  {
    id: "tech-1",
    legacyIds: ["male-tech"],
    name: "Arjun Nair",
    role: "Principal Systems Architect",
    track: "Technical Round 1",
    personalityDefault: "technical",
    voiceGender: "male",
    environment: "engineering-studio",
    seasideWindow: false,
    modelUrl: "/models/tech-1.glb",
    rocketboxRef: "Microsoft Rocketbox — Business Male (Male_Adult_12)",
    description:
      "Deep-dive systems interviewer testing architecture tradeoffs, APIs, and database rigor.",
  },
  {
    id: "tech-2",
    legacyIds: ["female-tech"],
    name: "Priya Sharma",
    role: "Staff Engineering Lead",
    track: "Technical Round 2",
    personalityDefault: "strict",
    voiceGender: "female",
    environment: "engineering-studio",
    seasideWindow: false,
    modelUrl: "/models/tech-2.glb",
    rocketboxRef: "Microsoft Rocketbox — Business Female (Female_Adult_14)",
    description:
      "Razor-sharp engineering lead probing algorithmic complexity, debugging, and edge cases.",
  },
  {
    id: "founder",
    legacyIds: [],
    name: "Rohan Kapoor",
    role: "Co-Founder & VP Engineering",
    track: "Founder Bar-Raiser",
    personalityDefault: "technical",
    voiceGender: "male",
    environment: "seaside-office",
    seasideWindow: true,
    modelUrl: "/models/founder.glb",
    rocketboxRef: "Microsoft Rocketbox — Executive Male (Male_Adult_03)",
    description:
      "Product-minded engineering founder in a sunlit coastal studio assessing ownership & velocity.",
  },
];

export const INTERVIEWER_ACTIVITIES = ["idle", "speaking", "listening", "thinking"];

export const INTERVIEWER_MOODS = [
  "friendly",
  "attentive",
  "inquisitive",
  "skeptical",
  "disapproving",
  "farewell",
];

export function resolveInterviewerProfile(profileId) {
  if (!profileId) return INTERVIEWER_PROFILES[0];
  const direct = INTERVIEWER_PROFILES.find(
    (p) => p.id === profileId || p.legacyIds.includes(profileId)
  );
  return direct || INTERVIEWER_PROFILES[0];
}
