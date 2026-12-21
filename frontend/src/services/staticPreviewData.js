/**
 * Transparent static-host preview data adapter used ONLY when the frontend is served
 * statically (e.g. Netlify Drop drag-and-drop) without a connected FastAPI backend
 * (VITE_API_BASE_URL unset and /api returning HTML fallback or unreachable).
 */

const DEMO_USERS = {
  "student@srit.edu": {
    id: "demo-student-1",
    email: "student@srit.edu",
    full_name: "Aarav Karthik",
    role: "student",
    college_name: "SRIT Campus",
    department: "Computer Science & Engineering",
    graduation_year: 2027,
    cgpa: 8.65,
    bio: "Final-year CSE student practicing full-stack & HR interviews in Static Netlify Preview.",
    preferences: {
      voice_enabled: true,
      voice_locale: "en-IN",
      tts_rate: 1.0,
      reduced_motion: false,
      share_with_placement_cell: false,
    },
  },
  "officer@srit.edu": {
    id: "demo-officer-1",
    email: "officer@srit.edu",
    full_name: "Dr. Meenakshi Sundaram",
    role: "officer",
    college_name: "SRIT Campus",
    department: "Training & Placement Cell",
    graduation_year: 2027,
    cgpa: 9.0,
    preferences: { voice_enabled: true, voice_locale: "en-IN", tts_rate: 1.0 },
  },
  "admin@srit.edu": {
    id: "demo-admin-1",
    email: "admin@srit.edu",
    full_name: "Platform Administrator",
    role: "admin",
    college_name: "SRIT Campus",
    department: "System Operations",
    graduation_year: 2027,
    cgpa: 9.0,
    preferences: { voice_enabled: true, voice_locale: "en-IN", tts_rate: 1.0 },
  },
};

const STATIC_ROLES = [
  {
    id: "role-fullstack",
    slug: "full-stack-developer",
    title: "Full Stack Developer",
    category: "Software Engineering",
    description: "End-to-end React/Node/Python engineering, REST APIs, databases, and scalable architecture.",
    required_skills: ["React", "JavaScript", "Python", "SQL", "REST API", "System Design"],
    experience_levels: ["Fresher / Entry", "Internship", "1-3 Years"],
  },
  {
    id: "role-frontend",
    slug: "frontend-developer",
    title: "Frontend Developer",
    category: "UI & Web Engineering",
    description: "Modern React interfaces, CSS/Tailwind architecture, accessibility, and browser performance.",
    required_skills: ["React", "JavaScript", "HTML5/CSS3", "Tailwind CSS", "Three.js"],
    experience_levels: ["Fresher / Entry", "Internship", "1-3 Years"],
  },
  {
    id: "role-backend",
    slug: "backend-developer",
    title: "Backend Developer",
    category: "Distributed Systems",
    description: "APIs, relational schema design, caching, authentication, and reliability engineering.",
    required_skills: ["Python", "FastAPI", "PostgreSQL", "REST API", "Authentication", "Redis"],
    experience_levels: ["Fresher / Entry", "Internship", "1-3 Years"],
  },
  {
    id: "role-java",
    slug: "java-developer",
    title: "Java Developer",
    category: "Enterprise Engineering",
    description: "Core Java, OOP, Spring Boot services, SQL joins, and multithreading.",
    required_skills: ["Java", "Spring Boot", "OOP", "SQL", "Collections"],
    experience_levels: ["Fresher / Entry", "Internship", "1-3 Years"],
  },
  {
    id: "role-python",
    slug: "python-developer",
    title: "Python Developer",
    category: "Application Development",
    description: "Pythonic APIs, data handling, async workflows, and automated unit testing.",
    required_skills: ["Python", "FastAPI", "SQLAlchemy", "Data Structures", "Testing"],
    experience_levels: ["Fresher / Entry", "Internship", "1-3 Years"],
  },
  {
    id: "role-aiml",
    slug: "ai-ml-engineer",
    title: "AI/ML Engineer",
    category: "Artificial Intelligence",
    description: "Machine learning foundations, NLP, LLM workflows, and model evaluation.",
    required_skills: ["Python", "Scikit-Learn", "NLP", "LLMs", "Linear Algebra"],
    experience_levels: ["Fresher / Entry", "Internship", "1-3 Years"],
  },
  {
    id: "role-iot",
    slug: "iot-engineer",
    title: "IoT Engineer",
    category: "Embedded & Cloud",
    description: "ESP32/RFID telemetry hardware integration, MQTT/REST pipelines, and time-series DB logging.",
    required_skills: ["ESP32", "RFID", "MQTT", "REST API", "SQL", "C/Python"],
    experience_levels: ["Fresher / Entry", "Internship", "1-3 Years"],
  },
];

const STATIC_COMPANIES = [
  {
    slug: "tcs",
    name: "TCS",
    focus: "NQT Fundamentals, Java/Python Core, SQL & HR Readiness",
    tracks: ["Technical", "HR", "Aptitude", "Coding"],
    sample_topics: ["OOP Principles", "Normalization", "SDLC & Teamwork"],
    ai_generated_questions: [
      "Explain a real project where you normalized database tables and resolved duplicate entries.",
      "How do you handle a tight project deadline when requirements change late?",
    ],
  },
  {
    slug: "infosys",
    name: "INFOSYS",
    focus: "DBMS, OOP, Clean Coding Logic & Behavioural Clarity",
    tracks: ["Technical", "HR", "Aptitude"],
    sample_topics: ["SQL Joins", "Time Complexity", "Project Ownership"],
    ai_generated_questions: [
      "Compare abstract classes vs interfaces in Java and give a practical example.",
    ],
  },
  {
    slug: "zoho",
    name: "ZOHO",
    focus: "Clean Logic Design, Modular Coding & Practical System Scenarios",
    tracks: ["Coding", "Technical", "HR"],
    sample_topics: ["Data Structures", "Modular API Design", "Edge-Case Handling"],
    ai_generated_questions: [
      "Design an inventory or attendance tracking schema preventing duplicate concurrent writes.",
    ],
  },
  {
    slug: "wipro",
    name: "WIPRO",
    focus: "Core CS Basics, Communication & Adaptability",
    tracks: ["Technical", "HR", "Aptitude"],
    sample_topics: ["OS Basics", "Web Foundations", "Team Collaboration"],
    ai_generated_questions: ["What is HTTP statelessness and how are sessions preserved?"],
  },
  {
    slug: "accenture",
    name: "ACCENTURE",
    focus: "Full-Stack Workflow, Cloud Literacy & Client Communication",
    tracks: ["Technical", "HR", "Behavioural"],
    sample_topics: ["REST APIs", "Cloud Basics", "STAR Method"],
    ai_generated_questions: ["Walk through a challenging bug you debugged and verified end-to-end."],
  },
  {
    slug: "cognizant",
    name: "COGNIZANT",
    focus: "Java/Python Engineering, Testing & Agile Delivery",
    tracks: ["Technical", "HR", "Aptitude"],
    sample_topics: ["SQL Queries", "Unit Testing", "Team Conflicts"],
    ai_generated_questions: ["How do primary keys and foreign keys maintain referential integrity?"],
  },
  {
    slug: "capgemini",
    name: "CAPGEMINI",
    focus: "Structured Reasoning, Web/DB Stack & Situational HR",
    tracks: ["Technical", "HR", "Aptitude"],
    sample_topics: ["Data Modeling", "Error Handling", "Leadership"],
    ai_generated_questions: ["Explain how you structure frontend-to-backend validation cleanly."],
  },
];

const STATIC_QUESTIONS = [
  {
    id: "q-static-1",
    title: "SQL Primary Key & Indexing",
    question_text: "What constraints does a SQL Primary Key enforce, and why are indexes important on high-traffic lookups?",
    category: "Technical",
    company_tag: "TCS",
    difficulty: "medium",
    key_concepts: ["Unique", "NOT NULL", "B-Tree Index"],
    sample_answer: "A primary key strictly enforces uniqueness and NOT NULL for every row, creating an index so point lookups resolve in logarithmic O(log n) time instead of full table scans.",
    bookmarked: false,
  },
  {
    id: "q-static-2",
    title: "HTTP Statelessness & JWT",
    question_text: "Why is HTTP called stateless, and how do REST APIs authenticate requests cleanly across calls?",
    category: "Technical",
    company_tag: "ZOHO",
    difficulty: "medium",
    key_concepts: ["Stateless protocol", "Authorization Bearer", "JWT signature"],
    sample_answer: "HTTP servers do not retain session state between raw requests, so clients attach signed JWT tokens or HTTP-only session cookies per request.",
    bookmarked: false,
  },
  {
    id: "q-static-3",
    title: "Handling Teammate Disagreement",
    question_text: "Tell me about a time a teammate disagreed with your technical approach near a deadline. How did you handle it?",
    category: "HR",
    company_tag: "INFOSYS",
    difficulty: "easy",
    key_concepts: ["Active Listening", "Objective Benchmark", "Shared Goal"],
    sample_answer: "I listened carefully to their concern, benchmarked both designs on sample data together, and we adopted the approach that minimized complexity and met our deadline.",
    bookmarked: false,
  },
];

const STATIC_PROBLEMS = [
  {
    id: "prob-two-sum",
    title: "Two Sum Indices",
    difficulty: "easy",
    description: "Given space-separated integers and a target integer on line 2, print the 0-based indices of two numbers summing to target.",
    sample_input: "2 7 11 15\n9",
    sample_output: "0 1",
    starter_code: {
      python: "nums = list(map(int, input().split()))\ntarget = int(input())\nseen = {}\nfor i, x in enumerate(nums):\n    if target - x in seen:\n        print(seen[target - x], i)\n        break\n    seen[x] = i\n",
      javascript: "// Deploy FastAPI backend (Piston/Judge0 sandbox) to execute untrusted code securely.",
      java: "// Deploy FastAPI backend (Piston/Judge0 sandbox) to execute untrusted code securely.",
      c: "// Deploy FastAPI backend (Piston/Judge0 sandbox) to execute untrusted code securely.",
    },
  },
];

const STATIC_AVATAR_PROFILES = {
  active_provider: "fallback_3d_human",
  photorealistic_configured: false,
  supported_providers: ["tavus", "did", "heygen"],
  profiles: [
    {
      id: "male-hr",
      name: "Vikram Menon",
      role: "Senior HR Director",
      gender: "male",
      specialty: "HR & Leadership (Default)",
      default_personality: "hr",
      voice_gender: "male",
      attire: "Formal Navy-Blue Tailored Suit & Crisp White Shirt",
      tagline: "Professional Indian corporate HR leader focused on confident communication, values, and project clarity.",
    },
    {
      id: "female-hr",
      name: "Ananya Iyer",
      role: "Lead Campus Talent Partner",
      gender: "female",
      specialty: "HR & Behavioural",
      default_personality: "hr",
      voice_gender: "female",
      tagline: "Warm, observant HR interviewer focused on communication and culture fit.",
    },
    {
      id: "male-tech",
      name: "Arjun Deshmukh",
      role: "Staff Systems Architect",
      gender: "male",
      specialty: "Technical & System Design",
      default_personality: "technical",
      voice_gender: "male",
      tagline: "Practical engineering interviewer probing architecture, databases, APIs, and code tradeoffs.",
    },
    {
      id: "female-tech",
      name: "Dr. Priya Nair",
      role: "Principal AI & Engineering Lead",
      gender: "female",
      specialty: "Deep Tech & Problem-Solving",
      default_personality: "strict",
      voice_gender: "female",
      tagline: "Sharp analytical interviewer testing deep fundamentals, edge cases, and optimization.",
    },
  ],
  personalities: [
    { id: "hr", label: "HR Interviewer", description: "Friendly, professional, conversational, explores background & STAR stories." },
    { id: "technical", label: "Technical Interviewer", description: "Serious yet approachable; evaluates practical system depth." },
    { id: "strict", label: "Strict Interviewer", description: "Formal, challenging, probes edge cases deeply." },
    { id: "friendly", label: "Friendly Interviewer", description: "Encouraging, supportive, helps candidates feel comfortable." },
  ],
};

function getSavedStaticUser() {
  try {
    const raw = localStorage.getItem("placement_ai_static_user");
    return raw ? JSON.parse(raw) : DEMO_USERS["student@srit.edu"];
  } catch {
    return DEMO_USERS["student@srit.edu"];
  }
}

export function handleStaticPreviewRequest(path, method = "GET", body = null) {
  const cleanPath = path.split("?")[0];

  if (cleanPath === "/system/status") {
    return {
      app_name: "PLACEMENT AI",
      environment: "static_netlify_preview",
      static_host_mode: true,
      database_dialect: "browser_static_preview",
      ai_engine: { configured: false, provider: "gemini", model: "gemini-2.5-flash" },
      avatar_engine: { provider: "fallback_3d_human", configured: false },
      neural_tts_configured: false,
      code_sandbox: { provider: "disabled_static_preview", configured: false, endpoint_set: false },
    };
  }

  if (cleanPath === "/auth/login" && method === "POST") {
    const email = (body?.email || "student@srit.edu").trim().toLowerCase();
    const matched = DEMO_USERS[email] || {
      ...DEMO_USERS["student@srit.edu"],
      email,
      full_name: email.split("@")[0],
    };
    localStorage.setItem("placement_ai_static_user", JSON.stringify(matched));
    return {
      access_token: `static-netlify-demo-${matched.role}`,
      user: matched,
    };
  }

  if (cleanPath === "/auth/register" && method === "POST") {
    const created = {
      ...DEMO_USERS["student@srit.edu"],
      email: body?.email || "student@srit.edu",
      full_name: body?.full_name || "Placement Candidate",
      role: body?.role === "officer" ? "officer" : "student",
      college_name: body?.college_name || "SRIT Campus",
      department: body?.department || "Computer Science & Engineering",
    };
    localStorage.setItem("placement_ai_static_user", JSON.stringify(created));
    return { access_token: `static-netlify-demo-${created.role}`, user: created };
  }

  if (cleanPath === "/auth/me") {
    if (method === "PUT" && body) {
      const updated = { ...getSavedStaticUser(), ...body };
      localStorage.setItem("placement_ai_static_user", JSON.stringify(updated));
      return updated;
    }
    return getSavedStaticUser();
  }

  if (cleanPath === "/dashboard/student") {
    return {
      stats: {
        total_interviews: 0,
        completed_interviews: 0,
        average_score: 0,
        best_score: 0,
        technical_knowledge: 0,
        communication_clarity: 0,
        resumes_uploaded: 0,
        coding_submissions: 0,
      },
      weekly_progress: [],
      recent_interviews: [],
      skill_gap_analysis: [],
      recommended_practice: [],
    };
  }

  if (cleanPath === "/student/campaigns") return [];
  if (cleanPath === "/resumes") return [];
  if (cleanPath === "/roles") return STATIC_ROLES;
  if (cleanPath === "/companies") return STATIC_COMPANIES;
  if (cleanPath.startsWith("/questions")) {
    if (cleanPath.endsWith("/bookmark")) return { bookmarked: true };
    return STATIC_QUESTIONS;
  }
  if (cleanPath === "/coding/problems") {
    return {
      sandbox_status: { provider: "disabled_static_preview", configured: false },
      problems: STATIC_PROBLEMS,
      recent_submissions: [],
    };
  }
  if (cleanPath === "/avatars/profiles") return STATIC_AVATAR_PROFILES;
  if (cleanPath === "/avatars/sessions") {
    return {
      mode: "fallback_3d_human",
      provider: "fallback_3d_human",
      configured: false,
      demo_mode: true,
      transport: "local_threejs_human_rig",
    };
  }
  if (cleanPath === "/reports" || cleanPath === "/history") return [];
  if (cleanPath === "/reports/smtp/status") {
    return {
      configured: false,
      has_password: false,
      smtp_host: "",
      smtp_port: 587,
      smtp_user: "",
      smtp_default_to: "",
      recipient_email: getSavedStaticUser()?.email || "",
      static_host_mode: true,
    };
  }
  if (cleanPath === "/reports/demo-email" && method === "POST") {
    return {
      email_delivery: {
        status: "smtp_not_configured",
        recipient: body?.recipient_email || getSavedStaticUser()?.email || "",
        detail: "Static site mode — switching to browser FormSubmit relay...",
      },
    };
  }
  if (cleanPath === "/improvement-plan") return { plan: null };
  if (cleanPath === "/officer/overview" || cleanPath === "/admin/overview") {
    return {
      summary: { total_students: 0, active_interviewees: 0, avg_score: 0, total_sessions: 0 },
      students: [],
      skill_gaps: [],
      campaigns: [],
      users: [],
      roles: STATIC_ROLES,
      audit_logs: [],
    };
  }

  const err = new Error(
    "This endpoint requires the live FastAPI backend (deploy Render backend & configure VITE_API_BASE_URL)."
  );
  err.status = 503;
  throw err;
}
