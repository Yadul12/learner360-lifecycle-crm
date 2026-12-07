// ─────────────────────────────────────────────────────────────────────────────
// Deterministic demo data generator.
// Seeds: 500 learners · 3 universities · 6 programs · 12 cohorts · 30 faculty
//        100 tickets · 1,500 attendance records · 1,000 assignment records
// Dates are generated relative to "now" so the demo always looks current.
// ─────────────────────────────────────────────────────────────────────────────
import type {
  Activity,
  AppSettings,
  AssignmentDef,
  AssignmentRecord,
  AttendanceRecord,
  AttendanceStatus,
  Cohort,
  Communication,
  Database,
  Faculty,
  Learner,
  MessageTemplate,
  OnboardingState,
  Program,
  Session,
  StaffRole,
  Ticket,
  TicketCategory,
  TicketPriority,
  TicketStatus,
  University,
} from "@/types";
import { ONBOARDING_STEPS, TICKET_CATEGORIES } from "@/types";
import { DAY_MS, addDays } from "@/lib/utils";
import { buildIndex } from "@/lib/derive";

export const DB_VERSION = 3;

export const SEED_COUNTS = {
  learners: 500,
  universities: 3,
  programs: 6,
  cohorts: 12,
  faculty: 30,
  tickets: 100,
  attendance: 1500,
  submissions: 1000,
};

export const DEFAULT_SETTINGS: AppSettings = {
  organisationName: "Learner360 Education Group",
  risk: {
    highAttendanceBelow: 60,
    mediumAttendanceBelow: 75,
    inactivityDaysHigh: 14,
    missingAssignmentsHigh: 2,
    overdueAssignmentsMedium: 1,
    decliningEngagementPct: 50,
    minSessionsForAttendance: 2,
  },
  certification: {
    minAttendance: 75,
    minAssignmentCompletion: 80,
    minAverageScore: 50,
    requireOnboardingComplete: true,
    requireNoOpenBlockingTickets: true,
    requireCohortCompleted: true,
  },
  sla: { Low: 120, Medium: 72, High: 48, Urgent: 24 },
};

// Mulberry32 PRNG — deterministic so every fresh demo has the same shape.
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = [
  "Aarav", "Vivaan", "Aditya", "Vihaan", "Arjun", "Sai", "Reyansh", "Ayaan", "Krishna", "Ishaan",
  "Rohan", "Kabir", "Dhruv", "Karan", "Nikhil", "Rahul", "Siddharth", "Varun", "Yash", "Aryan",
  "Ananya", "Diya", "Aadhya", "Saanvi", "Pari", "Anika", "Navya", "Myra", "Sara", "Ira",
  "Priya", "Sneha", "Kavya", "Meera", "Riya", "Neha", "Pooja", "Tanvi", "Isha", "Nisha",
  "Fatima", "Zara", "Ayesha", "Imran", "Farhan", "Daniel", "Sophia", "Liam", "Emma", "Noah",
  "Olivia", "Ethan", "Grace", "Lucas", "Chloe", "Joshua", "Hannah", "Kevin", "Sanjana", "Harini",
  "Lakshmi", "Vikram", "Arvind", "Gautam", "Manish", "Deepika", "Shreya", "Aishwarya", "Rakesh", "Suresh",
];
const LAST = [
  "Sharma", "Verma", "Patel", "Iyer", "Reddy", "Nair", "Menon", "Gupta", "Singh", "Kumar",
  "Rao", "Joshi", "Desai", "Mehta", "Kapoor", "Chopra", "Banerjee", "Mukherjee", "Das", "Pillai",
  "Krishnan", "Bhat", "Kulkarni", "Shetty", "Agarwal", "Malhotra", "Saxena", "Thomas", "Fernandes", "D'Souza",
  "Khan", "Ali", "Siddiqui", "Hussain", "Chatterjee", "Bose", "Naidu", "Choudhary", "Mishra", "Pandey",
];
const CITIES = ["Bengaluru", "Pune", "Hyderabad", "Chennai", "Mumbai", "Delhi", "Kochi", "Ahmedabad", "Jaipur", "Kolkata", "Mysuru", "Nagpur"];

const UNIVERSITIES: Omit<University, "id">[] = [
  { name: "Northbridge University", shortName: "NBU", city: "Bengaluru" },
  { name: "Westfield Institute of Technology", shortName: "WIT", city: "Pune" },
  { name: "Crescent Valley University", shortName: "CVU", city: "Hyderabad" },
];

const PROGRAMS: Omit<Program, "id" | "universityId">[] = [
  { name: "MBA in Business Analytics", code: "MBA-BA", durationWeeks: 24 },
  { name: "PG Diploma in Data Science", code: "PGD-DS", durationWeeks: 22 },
  { name: "Executive Program in Digital Marketing", code: "EP-DM", durationWeeks: 20 },
  { name: "M.Sc. Artificial Intelligence", code: "MSC-AI", durationWeeks: 24 },
  { name: "BBA in Global Business", code: "BBA-GB", durationWeeks: 22 },
  { name: "PG Certificate in Product Management", code: "PGC-PM", durationWeeks: 20 },
];

const SESSION_TOPICS: Record<string, string[]> = {
  "MBA-BA": ["Analytics foundations", "Statistics for managers", "Excel modelling", "SQL for business", "Data visualisation", "Forecasting", "Marketing analytics", "Customer analytics", "Supply chain analytics", "HR analytics", "Decision models", "Capstone briefing"],
  "PGD-DS": ["Python fundamentals", "NumPy & pandas", "Exploratory analysis", "Probability", "Regression", "Classification", "Clustering", "Feature engineering", "Model evaluation", "Deep learning intro", "MLOps basics", "Capstone briefing"],
  "EP-DM": ["Digital strategy", "SEO", "Content marketing", "Social media", "Paid search", "Email marketing", "Web analytics", "Marketing automation", "Influencer marketing", "Brand building", "Performance marketing", "Capstone briefing"],
  "MSC-AI": ["Linear algebra", "Optimisation", "Machine learning", "Neural networks", "Computer vision", "NLP", "Reinforcement learning", "Generative models", "AI ethics", "Responsible AI", "Research methods", "Thesis briefing"],
  "BBA-GB": ["Principles of management", "Micro economics", "Financial accounting", "Business law", "Organisational behaviour", "Marketing management", "International trade", "Business communication", "Operations", "Corporate finance", "Strategy", "Project briefing"],
  "PGC-PM": ["Product thinking", "User research", "Problem framing", "Roadmapping", "Prioritisation", "Metrics & analytics", "UX for PMs", "Agile delivery", "Go-to-market", "Pricing", "Stakeholder management", "Capstone briefing"],
};

const DEPARTMENTS = ["Business School", "Computer Science", "Data Science", "Management", "Learner Success", "Academic Operations"];
const STAFF_FIRST = ["Ananya", "Rajesh", "Meenakshi", "Arun", "Kavitha", "Sanjay", "Lalitha", "Prakash", "Divya", "Mohan", "Revathi", "Naveen", "Swati", "Harish", "Geeta", "Vinod", "Shalini", "Ashok", "Usha", "Ramesh", "Bhavna", "Sunil", "Padma", "Girish", "Rekha", "Anil", "Jyoti", "Sameer", "Nandini", "Tarun"];
const STAFF_LAST = ["Rao", "Krishnan", "Sundaram", "Prasad", "Menon", "Gupta", "Iyer", "Shenoy", "Kulkarni", "Raman", "Bhatt", "Hegde", "Joshi", "Nair", "Varma", "Pai", "Murthy", "Kamath", "Srinivasan", "Reddy", "Sethi", "Ghosh", "Chandra", "Kini", "Arora", "Dutta", "Sinha", "Ahuja", "Bajaj", "Goyal"];

type Persona = "star" | "steady" | "wavering" | "disengaged";
const PERSONA_PROFILE: Record<Persona, { attend: number; submit: number; score: number; lastActive: [number, number]; logins: number }> = {
  star: { attend: 0.95, submit: 0.97, score: 84, lastActive: [0, 3], logins: 9 },
  steady: { attend: 0.84, submit: 0.88, score: 71, lastActive: [0, 6], logins: 6 },
  wavering: { attend: 0.66, submit: 0.62, score: 58, lastActive: [5, 12], logins: 4 },
  disengaged: { attend: 0.38, submit: 0.3, score: 44, lastActive: [16, 40], logins: 2 },
};

export const DEFAULT_TEMPLATES: Omit<MessageTemplate, "updatedAt">[] = [
  {
    id: "TPL-01",
    name: "Welcome to your programme",
    category: "Welcome",
    channel: "Email",
    subject: "Welcome to {{program}}, {{firstName}}!",
    body: "Hi {{firstName}},\n\nWelcome to {{program}} at {{university}}. You have been allocated to {{cohort}}.\n\nYour LMS access details will arrive shortly. Your learner success coordinator, {{owner}}, is your first point of contact for any questions.\n\nWe look forward to supporting your learning journey.\n\nWarm regards,\nLearner Success Team",
  },
  {
    id: "TPL-02",
    name: "Attendance warning",
    category: "Attendance warning",
    channel: "Email",
    subject: "Your attendance in {{cohort}} needs attention",
    body: "Hi {{firstName}},\n\nYour current attendance is {{attendance}}, which is below the programme requirement of {{minAttendance}}. Regular attendance is required for certification.\n\nIf something is making it difficult to attend, please reply to this message or contact {{owner}} so we can help.\n\nRegards,\nLearner Success Team",
  },
  {
    id: "TPL-03",
    name: "Assignment reminder",
    category: "Assignment reminder",
    channel: "Email",
    subject: "Reminder: outstanding assignments in {{program}}",
    body: "Hi {{firstName}},\n\nOur records show {{outstanding}} outstanding assignment(s). Your current completion rate is {{completion}}.\n\nPlease submit through the LMS as soon as possible. If you need an extension, contact {{owner}}.\n\nRegards,\nAcademic Operations",
  },
  {
    id: "TPL-04",
    name: "Inactivity follow-up",
    category: "Inactivity follow-up",
    channel: "Email",
    subject: "We haven't seen you in a while, {{firstName}}",
    body: "Hi {{firstName}},\n\nWe noticed you have not been active on the learning platform for {{daysInactive}} days. We want to make sure everything is okay.\n\nCould you reply with a convenient time for a quick call with {{owner}}?\n\nBest,\nLearner Success Team",
  },
  {
    id: "TPL-05",
    name: "Certification eligibility",
    category: "Certification notification",
    channel: "Email",
    subject: "Congratulations — you are eligible for certification",
    body: "Hi {{firstName}},\n\nCongratulations! You have met all requirements for {{program}}. Your certificate is now being processed and you will be notified once it is issued.\n\nWell done on this achievement.\n\nRegards,\nCertification Office",
  },
  {
    id: "TPL-06",
    name: "Attendance nudge (SMS)",
    category: "Attendance warning",
    channel: "SMS",
    subject: "Attendance nudge",
    body: "Hi {{firstName}}, your attendance in {{cohort}} is {{attendance}}. Please join the next session. Need help? Contact {{owner}}.",
  },
];

/** Adjust per-item counts so they sum exactly to `total` while respecting [min,max]. */
function distribute(total: number, maxes: number[], base: number, rand: () => number): number[] {
  const counts = maxes.map((m) => Math.min(m, base));
  let sum = counts.reduce((a, b) => a + b, 0);
  let guard = 0;
  while (sum !== total && guard++ < 200000) {
    const i = Math.floor(rand() * counts.length);
    if (sum < total && counts[i]! < maxes[i]!) {
      counts[i]!++;
      sum++;
    } else if (sum > total && counts[i]! > 1) {
      counts[i]!--;
      sum--;
    }
  }
  return counts;
}

export function generateSeed(now: Date = new Date()): Database {
  const r = rng(360_2026);
  const pick = <T,>(arr: readonly T[]) => arr[Math.floor(r() * arr.length)]!;
  const between = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  const chance = (p: number) => r() < p;
  const iso = (d: Date) => d.toISOString();
  const daysAgo = (n: number, hour = 10) => {
    const d = addDays(now, -n);
    d.setHours(hour, between(0, 59), 0, 0);
    return d;
  };

  // ── Universities, programs, faculty ──
  const universities: University[] = UNIVERSITIES.map((u, i) => ({ ...u, id: `U-0${i + 1}` }));
  const programs: Program[] = PROGRAMS.map((p, i) => ({ ...p, id: `P-0${i + 1}`, universityId: universities[Math.floor(i / 2)]!.id }));

  const roles: StaffRole[] = [
    ...Array<StaffRole>(6).fill("Program Manager"),
    ...Array<StaffRole>(12).fill("Faculty"),
    ...Array<StaffRole>(6).fill("Support Officer"),
    ...Array<StaffRole>(6).fill("Learner Success Coordinator"),
  ];
  const faculty: Faculty[] = roles.map((role, i) => {
    const name = `${STAFF_FIRST[i]} ${STAFF_LAST[i]}`;
    return {
      id: `F-${String(i + 1).padStart(3, "0")}`,
      name,
      email: `${STAFF_FIRST[i]!.toLowerCase()}.${STAFF_LAST[i]!.toLowerCase()}@learner360.edu`,
      role,
      universityId: universities[i % 3]!.id,
      department:
        role === "Support Officer" ? "Academic Operations" : role === "Learner Success Coordinator" ? "Learner Success" : DEPARTMENTS[i % 4]!,
    };
  });
  const byRole = (role: StaffRole, uni?: string) => faculty.filter((f) => f.role === role && (!uni || f.universityId === uni));

  // ── Cohorts: two per program — one finishing, one mid-way ──
  const cohorts: Cohort[] = [];
  const monthName = (d: Date) => d.toLocaleString("en-GB", { month: "short", year: "numeric" });
  programs.forEach((p, pi) => {
    const weeks = p.durationWeeks;
    const startA = daysAgo(weeks * 7 + between(-16, 24), 9); // ends between ~24 days ago and ~16 days ahead
    const startB = daysAgo(between(52, 80), 9);
    [startA, startB].forEach((start, k) => {
      const end = addDays(start, weeks * 7);
      cohorts.push({
        id: `C-${String(pi * 2 + k + 1).padStart(2, "0")}`,
        programId: p.id,
        name: `${p.code} · ${monthName(start)}`,
        startDate: iso(start),
        endDate: iso(end),
        coordinatorId: pick(byRole("Learner Success Coordinator", p.universityId)).id,
        capacity: 50,
      });
    });
  });

  // ── Sessions: weekly per cohort ──
  const sessions: Session[] = [];
  let sessionSeq = 1;
  for (const c of cohorts) {
    const prog = programs.find((p) => p.id === c.programId)!;
    const topics = SESSION_TOPICS[prog.code]!;
    const fac = faculty.filter((f) => f.role === "Faculty" && f.universityId === prog.universityId);
    const total = Math.round(prog.durationWeeks / 2); // fortnightly live sessions
    for (let n = 0; n < total; n++) {
      const date = addDays(new Date(c.startDate), n * 14 + 3);
      date.setHours(18, 30, 0, 0);
      sessions.push({
        id: `S-${String(sessionSeq++).padStart(4, "0")}`,
        cohortId: c.id,
        number: n + 1,
        title: `Session ${n + 1}: ${topics[n % topics.length]}`,
        date: iso(date),
        facultyId: fac.length ? fac[n % fac.length]!.id : faculty[6]!.id,
      });
    }
  }

  // ── Assignment definitions: 4 per cohort ──
  const assignments: AssignmentDef[] = [];
  let asSeq = 1;
  for (const c of cohorts) {
    const start = new Date(c.startDate).getTime();
    const end = new Date(c.endDate).getTime();
    const span = end - start;
    const defs: [string, AssignmentDef["type"], number][] = [
      ["Assignment 1: Case analysis", "Assignment", 0.22],
      ["Quiz 1: Core concepts", "Quiz", 0.38],
      ["Assignment 2: Applied project", "Assignment", 0.6],
      ["Final assessment", "Exam", 0.88],
    ];
    for (const [title, type, frac] of defs) {
      const due = new Date(start + span * frac);
      due.setHours(23, 59, 0, 0);
      assignments.push({ id: `AS-${String(asSeq++).padStart(3, "0")}`, cohortId: c.id, title, type, dueDate: iso(due), maxScore: 100 });
    }
  }

  // ── Learners ──
  const learners: Learner[] = [];
  const personas = new Map<string, Persona>();
  const usedEmails = new Set<string>();
  for (let i = 0; i < SEED_COUNTS.learners; i++) {
    const firstName = pick(FIRST);
    const lastName = pick(LAST);
    const program = programs[i % programs.length]!;
    const progCohorts = cohorts.filter((c) => c.programId === program.id);
    const cohort = chance(0.5) ? progCohorts[0]! : progCohorts[1]!;
    const id = `L-${10001 + i}`;
    const roll = r();
    const persona: Persona = roll < 0.27 ? "star" : roll < 0.67 ? "steady" : roll < 0.86 ? "wavering" : "disengaged";
    personas.set(id, persona);

    // Onboarding progression
    const prog = r();
    let stepsDone = 7;
    if (prog < 0.05) stepsDone = 1;
    else if (prog < 0.08) stepsDone = 2;
    else if (prog < 0.1) stepsDone = 3;
    else if (prog < 0.115) stepsDone = 4;
    else if (prog < 0.13) stepsDone = 5;
    else if (prog < 0.16) stepsDone = 6;

    const cohortStart = new Date(cohort.startDate);
    const regDate = stepsDone >= 4 ? addDays(cohortStart, -between(12, 40)) : daysAgo(between(1, 25));
    const onboarding = {} as OnboardingState;
    ONBOARDING_STEPS.forEach((s, k) => {
      if (k < stepsDone) {
        const d = addDays(regDate, k === 0 ? 0 : Math.min(k * between(1, 3), stepsDone >= 4 ? 30 : 20));
        onboarding[s.key] = iso(d.getTime() > now.getTime() ? now : d);
      } else onboarding[s.key] = null;
    });
    const hasCohort = stepsDone >= 5;
    const statusRoll = r();
    const status: Learner["status"] = hasCohort && statusRoll < 0.035 ? "Withdrawn" : hasCohort && statusRoll < 0.055 ? "Deferred" : "Active";

    let email = `${firstName}.${lastName}`.toLowerCase().replace(/[^a-z.]/g, "") + "@mail.com";
    let n = 2;
    while (usedEmails.has(email)) email = `${firstName}.${lastName}${n++}`.toLowerCase().replace(/[^a-z0-9.]/g, "") + "@mail.com";
    usedEmails.add(email);

    const uni = program.universityId;
    const owners = [...byRole("Learner Success Coordinator", uni), ...byRole("Program Manager", uni)];
    learners.push({
      id,
      firstName,
      lastName,
      email,
      phone: `+91 ${pick(["98", "97", "99", "96", "90", "88", "70", "81"])}${between(100, 999)} ${between(10000, 99999)}`,
      dateOfBirth: iso(new Date(between(1985, 2005), between(0, 11), between(1, 28))),
      city: pick(CITIES),
      universityId: uni,
      programId: program.id,
      cohortId: hasCohort ? cohort.id : null,
      registrationDate: onboarding.registration!,
      enrolmentDate: onboarding.enrolmentConfirmation,
      status,
      onboarding,
      ownerId: pick(owners).id,
      certification: { approvedAt: null, approvedBy: null, issuedAt: null, certificateNo: null },
      tags: persona === "star" && chance(0.3) ? ["Scholarship"] : chance(0.08) ? ["Working professional"] : [],
      notes: "",
      createdAt: onboarding.registration!,
      updatedAt: onboarding.registration!,
    });
  }

  // ── Attendance: exactly 1,500 session records (most recent sessions per learner) ──
  const tracked = learners.filter((l) => l.cohortId);
  const pastSessionsByCohort = new Map<string, Session[]>();
  for (const c of cohorts) {
    pastSessionsByCohort.set(
      c.id,
      sessions.filter((s) => s.cohortId === c.id && new Date(s.date).getTime() < now.getTime()).sort((a, b) => b.number - a.number),
    );
  }
  const attCounts = distribute(
    SEED_COUNTS.attendance,
    tracked.map((l) => Math.min(6, pastSessionsByCohort.get(l.cohortId!)!.length)),
    3,
    r,
  );
  const attendance: AttendanceRecord[] = [];
  let attSeq = 1;
  tracked.forEach((l, i) => {
    const prof = PERSONA_PROFILE[personas.get(l.id)!];
    const list = pastSessionsByCohort.get(l.cohortId!)!.slice(0, attCounts[i]);
    const withdrawnPenalty = l.status !== "Active" ? 0.35 : 0;
    list.forEach((s, k) => {
      // wavering learners decline over time: most recent sessions (k=0) are worse
      const decay = personas.get(l.id) === "wavering" && k < 2 ? 0.15 : 0;
      const p = prof.attend - withdrawnPenalty - decay;
      let status: AttendanceStatus;
      const x = r();
      if (x < p) status = r() < 0.1 ? "Late" : "Present";
      else status = r() < 0.12 ? "Excused" : "Absent";
      attendance.push({
        id: `A-${String(attSeq++).padStart(6, "0")}`,
        learnerId: l.id,
        cohortId: l.cohortId!,
        sessionId: s.id,
        date: s.date,
        status,
        markedBy: s.facultyId,
      });
    });
  });

  // ── Submissions: exactly 1,000 records (earliest assignments per learner) ──
  const defsByCohort = new Map<string, AssignmentDef[]>();
  for (const c of cohorts) defsByCohort.set(c.id, assignments.filter((a) => a.cohortId === c.id));
  const subCounts = distribute(
    SEED_COUNTS.submissions,
    tracked.map((l) => {
      const defs = defsByCohort.get(l.cohortId!)!;
      const relevant = defs.filter((d) => new Date(d.dueDate).getTime() < now.getTime() + 21 * DAY_MS).length;
      return Math.max(1, relevant);
    }),
    2,
    r,
  );
  const submissions: AssignmentRecord[] = [];
  let subSeq = 1;
  tracked.forEach((l, i) => {
    const persona = personas.get(l.id)!;
    const prof = PERSONA_PROFILE[persona];
    const defs = defsByCohort.get(l.cohortId!)!.slice(0, subCounts[i]);
    defs.forEach((d) => {
      const due = new Date(d.dueDate);
      const isPast = due.getTime() < now.getTime();
      let status: AssignmentRecord["status"] = "Pending";
      let submittedAt: string | null = null;
      let score: number | null = null;
      if (isPast) {
        if (r() < prof.submit - (l.status !== "Active" ? 0.3 : 0)) {
          const sub = addDays(due, -between(0, 4));
          submittedAt = iso(sub.getTime() > now.getTime() ? now : sub);
          const daysSinceDue = (now.getTime() - due.getTime()) / DAY_MS;
          if (daysSinceDue > 4) {
            status = "Graded";
            score = Math.max(18, Math.min(100, Math.round(prof.score + (r() - 0.5) * 30)));
          } else status = "Submitted";
        }
      } else if (r() < (persona === "star" ? 0.4 : 0.1)) {
        status = "Submitted";
        submittedAt = iso(daysAgo(between(0, 2)));
      }
      submissions.push({
        id: `SB-${String(subSeq++).padStart(5, "0")}`,
        learnerId: l.id,
        assignmentId: d.id,
        cohortId: l.cohortId!,
        status,
        submittedAt,
        score,
        feedback: status === "Graded" ? (score! >= 75 ? "Strong work — well structured." : score! >= 50 ? "Meets expectations; see rubric comments." : "Below expectations — please book a feedback session.") : "",
      });
    });
  });

  // ── Activities (LMS logins/sessions + staff notes) ──
  const activities: Activity[] = [];
  let actSeq = 1;
  for (const l of learners) {
    const persona = personas.get(l.id)!;
    const prof = PERSONA_PROFILE[persona];
    if (!l.onboarding.lmsAccess) {
      if (chance(0.3)) {
        activities.push({ id: `ACT-${actSeq++}`, learnerId: l.id, type: "lms_login", date: iso(daysAgo(between(0, 10), between(8, 22))), description: "Visited learner portal", actor: "Learner", engagement: true });
      }
      continue;
    }
    if (l.status !== "Active") continue;
    const last = between(prof.lastActive[0], prof.lastActive[1]);
    const count = Math.max(1, prof.logins + between(-1, 2));
    for (let k = 0; k < count; k++) {
      let age: number;
      if (k === 0) age = last;
      else if (persona === "wavering") age = between(Math.max(last, 15), 28); // activity concentrated in the prior window
      else age = between(last, last + 26);
      activities.push({
        id: `ACT-${actSeq++}`,
        learnerId: l.id,
        type: chance(0.6) ? "lms_login" : "lms_session",
        date: iso(daysAgo(age, between(7, 23))),
        description: chance(0.6) ? "Logged in to LMS" : pick(["Watched recorded lecture", "Downloaded course material", "Posted in discussion forum", "Completed practice quiz", "Viewed assignment brief"]),
        actor: "Learner",
        engagement: true,
      });
    }
  }

  // ── Tickets: exactly 100 ──
  const supportStaff = faculty.filter((f) => f.role === "Support Officer" || f.role === "Learner Success Coordinator");
  const SUBJECTS: Record<TicketCategory, string[]> = {
    Academic: ["Clarification on assignment rubric", "Request for assignment extension", "Grade review request", "Unable to understand module content"],
    "LMS access": ["Cannot log in to LMS", "Course not visible in LMS", "Password reset not working", "Video lectures not loading"],
    "Faculty concerns": ["Session started late repeatedly", "Feedback on faculty responsiveness", "Request for additional doubt-clearing session"],
    Enrolment: ["Change of cohort request", "Enrolment confirmation not received", "Document re-upload request"],
    "Payment status": ["Fee receipt not generated", "Instalment status incorrect", "Refund status enquiry"],
    Certification: ["Certificate name correction", "When will certificate be issued?", "Transcript request"],
    "General support": ["Update contact details", "Request for ID card", "Holiday calendar query"],
  };
  const catWeights: [TicketCategory, number][] = [
    ["Academic", 0.24], ["LMS access", 0.22], ["Faculty concerns", 0.08], ["Enrolment", 0.12], ["Payment status", 0.12], ["Certification", 0.1], ["General support", 0.12],
  ];
  const pickCat = () => {
    let x = r();
    for (const [c, w] of catWeights) {
      if ((x -= w) < 0) return c;
    }
    return TICKET_CATEGORIES[0];
  };
  const tickets: Ticket[] = [];
  const enrolledActive = learners.filter((l) => l.onboarding.enrolmentConfirmation);
  for (let i = 0; i < SEED_COUNTS.tickets; i++) {
    const learner = pick(enrolledActive);
    const category = pickCat();
    const priority: TicketPriority = pick(["Low", "Medium", "Medium", "High", "High", "Urgent"] as const);
    const ageDays = between(0, 58);
    const created = daysAgo(ageDays, between(9, 18));
    const dueAt = new Date(created.getTime() + DEFAULT_SETTINGS.sla[priority] * 3600_000);
    const owner = pick(supportStaff);
    const pResolved = ageDays > 20 ? 0.85 : ageDays > 7 ? 0.55 : 0.2;
    let status: TicketStatus;
    const x = r();
    if (x < pResolved) status = chance(0.6) ? "Closed" : "Resolved";
    else status = pick(["Open", "In Progress", "In Progress", "Escalated"] as const);
    const history: Ticket["history"] = [{ date: iso(created), action: "Ticket created", by: `${learner.firstName} ${learner.lastName}`, note: "Raised via learner portal" }];
    history.push({ date: iso(new Date(created.getTime() + 2 * 3600_000)), action: `Assigned to ${owner.name}`, by: "Auto-assignment" });
    let resolvedAt: string | null = null;
    let escalationLevel = 0;
    if (status !== "Open") history.push({ date: iso(new Date(created.getTime() + 6 * 3600_000)), action: "Status changed to In Progress", by: owner.name });
    if (status === "Escalated" || (status !== "Open" && status !== "In Progress" && chance(0.15))) {
      escalationLevel = 1;
      history.push({ date: iso(new Date(created.getTime() + 30 * 3600_000)), action: "Escalated to Program Manager", by: owner.name, note: "Requires programme-level decision" });
    }
    let resolutionNotes = "";
    if (status === "Resolved" || status === "Closed") {
      const hours = between(4, DEFAULT_SETTINGS.sla[priority] + 48);
      const res = new Date(Math.min(created.getTime() + hours * 3600_000, now.getTime()));
      resolvedAt = iso(res);
      resolutionNotes = pick(["Issue resolved and confirmed with learner.", "Access restored; learner confirmed login.", "Information provided; learner satisfied.", "Corrected record in system.", "Coordinated with faculty; learner informed of outcome."]);
      history.push({ date: resolvedAt, action: "Resolved", by: owner.name, note: resolutionNotes });
      if (status === "Closed") history.push({ date: iso(new Date(res.getTime() + 24 * 3600_000 > now.getTime() ? now.getTime() : res.getTime() + 24 * 3600_000)), action: "Closed", by: owner.name });
    }
    tickets.push({
      id: `TCK-${1001 + i}`,
      learnerId: learner.id,
      category,
      subject: pick(SUBJECTS[category]),
      description: `Learner reported: ${pick(SUBJECTS[category]).toLowerCase()}. Please investigate and update the learner.`,
      priority,
      ownerId: owner.id,
      createdAt: iso(created),
      dueAt: iso(dueAt),
      status,
      escalationLevel,
      resolutionNotes,
      resolvedAt,
      history,
    });
  }
  tickets.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  // ── Templates ──
  const templates: MessageTemplate[] = DEFAULT_TEMPLATES.map((t) => ({ ...t, updatedAt: iso(daysAgo(90)) }));

  // ── Communications (welcome + follow-ups) ──
  const communications: Communication[] = [];
  let comSeq = 1;
  const facultyById = new Map(faculty.map((f) => [f.id, f]));
  const progById = new Map(programs.map((p) => [p.id, p]));
  for (const l of learners) {
    if (l.onboarding.welcomeCommunication) {
      const p = progById.get(l.programId)!;
      communications.push({
        id: `COM-${String(comSeq++).padStart(5, "0")}`,
        learnerId: l.id,
        channel: "Email",
        direction: "Outbound",
        templateId: "TPL-01",
        subject: `Welcome to ${p.name}, ${l.firstName}!`,
        body: `Hi ${l.firstName}, welcome to ${p.name}.`,
        sentAt: l.onboarding.welcomeCommunication,
        sentBy: facultyById.get(l.ownerId!)?.name ?? "Learner Success Team",
        mode: "simulated",
      });
    }
    const persona = personas.get(l.id)!;
    if (l.cohortId && (persona === "disengaged" || persona === "wavering") && chance(0.45)) {
      const call = chance(0.5);
      communications.push({
        id: `COM-${String(comSeq++).padStart(5, "0")}`,
        learnerId: l.id,
        channel: call ? "Phone call" : "Email",
        direction: "Outbound",
        templateId: call ? null : "TPL-04",
        subject: call ? "Engagement check-in call" : `We haven't seen you in a while, ${l.firstName}`,
        body: call ? "Discussed recent absence; learner cited work commitments." : `Hi ${l.firstName}, we noticed you have not been active recently.`,
        sentAt: iso(daysAgo(between(3, 20))),
        sentBy: facultyById.get(l.ownerId!)?.name ?? "Learner Success Team",
        mode: call ? "recorded" : "simulated",
        outcome: call ? pick(["Reached — agreed to attend next session", "No answer — voicemail left", "Reached — requested extension"]) : undefined,
      });
    }
  }

  // ── Certification: approve/issue some eligible learners in completed cohorts ──
  const db: Database = {
    version: DB_VERSION,
    seededAt: iso(now),
    universities,
    programs,
    cohorts,
    faculty,
    learners,
    sessions,
    attendance,
    assignments,
    submissions,
    activities,
    tickets,
    templates,
    communications,
    savedViews: [
      { id: "VIEW-1", name: "High risk — all programmes", page: "learners", filters: { risk: "High" }, createdAt: iso(now) },
      { id: "VIEW-2", name: "Onboarding incomplete", page: "learners", filters: { onboarding: "incomplete" }, createdAt: iso(now) },
    ],
    settings: structuredClone(DEFAULT_SETTINGS),
    readNotifications: [],
  };
  const idx = buildIndex(db, now);
  let certSeq = 1;
  const pms = faculty.filter((f) => f.role === "Program Manager");
  for (const l of learners) {
    const s = idx.stats.get(l.id)!;
    if (!s.certificationEligible) continue;
    const x = r();
    if (x < 0.55) {
      const approved = daysAgo(between(3, 12));
      l.certification = {
        approvedAt: iso(approved),
        approvedBy: pick(pms).id,
        issuedAt: x < 0.4 ? iso(addDays(approved, between(1, 3))) : null,
        certificateNo: x < 0.4 ? `L360-${new Date().getFullYear()}-${String(certSeq++).padStart(5, "0")}` : null,
      };
    }
  }
  return db;
}
