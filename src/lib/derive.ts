// ─────────────────────────────────────────────────────────────────────────────
// Derived metrics engine.
// Everything here is a pure function of the persisted records + settings, so
// every number in the UI can be traced back to actual data.
// ─────────────────────────────────────────────────────────────────────────────
import type {
  Activity,
  AppSettings,
  AssignmentDef,
  AssignmentRecord,
  AttendanceRecord,
  CertificationCondition,
  CertificationStatus,
  Cohort,
  Communication,
  Database,
  EngagementStatus,
  Faculty,
  ID,
  Learner,
  LearnerStats,
  LifecycleStage,
  Program,
  RiskReason,
  RiskLevel,
  Session,
  TemplateCategory,
  Ticket,
  University,
} from "@/types";
import { ONBOARDING_STEPS } from "@/types";
import { DAY_MS, average, groupBy } from "@/lib/utils";

export type EffectiveSubmissionStatus = "Graded" | "Submitted" | "Missing" | "Overdue" | "Pending";

export const OPEN_TICKET_STATUSES = new Set(["Open", "In Progress", "Escalated"]);
export const BLOCKING_TICKET_CATEGORIES = new Set(["Payment status", "Certification"]);
export const MISSING_AFTER_DAYS = 7;

export function effectiveSubmissionStatus(
  rec: AssignmentRecord,
  def: AssignmentDef | undefined,
  now: Date,
): EffectiveSubmissionStatus {
  if (rec.status === "Graded") return "Graded";
  if (rec.status === "Submitted") return "Submitted";
  if (rec.status === "Missing") return "Missing";
  if (!def) return "Pending";
  const due = new Date(def.dueDate).getTime();
  const t = now.getTime();
  if (due >= t) return "Pending";
  if (t - due > MISSING_AFTER_DAYS * DAY_MS) return "Missing";
  return "Overdue";
}

export function isTicketOpen(t: Ticket) {
  return OPEN_TICKET_STATUSES.has(t.status);
}

export function isTicketOverdue(t: Ticket, now: Date) {
  return isTicketOpen(t) && new Date(t.dueAt).getTime() < now.getTime();
}

export interface DerivedIndex {
  now: Date;
  universityById: Map<ID, University>;
  programById: Map<ID, Program>;
  cohortById: Map<ID, Cohort>;
  facultyById: Map<ID, Faculty>;
  learnerById: Map<ID, Learner>;
  sessionById: Map<ID, Session>;
  assignmentById: Map<ID, AssignmentDef>;
  attendanceByLearner: Map<ID, AttendanceRecord[]>;
  attendanceBySession: Map<ID, AttendanceRecord[]>;
  submissionsByLearner: Map<ID, AssignmentRecord[]>;
  activitiesByLearner: Map<ID, Activity[]>;
  ticketsByLearner: Map<ID, Ticket[]>;
  commsByLearner: Map<ID, Communication[]>;
  sessionsByCohort: Map<ID, Session[]>;
  assignmentsByCohort: Map<ID, AssignmentDef[]>;
  stats: Map<ID, LearnerStats>;
}

const EMPTY: never[] = [];

export function buildIndex(db: Database, now: Date = new Date()): DerivedIndex {
  const idx: DerivedIndex = {
    now,
    universityById: new Map(db.universities.map((u) => [u.id, u])),
    programById: new Map(db.programs.map((p) => [p.id, p])),
    cohortById: new Map(db.cohorts.map((c) => [c.id, c])),
    facultyById: new Map(db.faculty.map((f) => [f.id, f])),
    learnerById: new Map(db.learners.map((l) => [l.id, l])),
    sessionById: new Map(db.sessions.map((s) => [s.id, s])),
    assignmentById: new Map(db.assignments.map((a) => [a.id, a])),
    attendanceByLearner: groupBy(db.attendance, (a) => a.learnerId),
    attendanceBySession: groupBy(db.attendance, (a) => a.sessionId),
    submissionsByLearner: groupBy(db.submissions, (s) => s.learnerId),
    activitiesByLearner: groupBy(db.activities, (a) => a.learnerId),
    ticketsByLearner: groupBy(db.tickets, (t) => t.learnerId),
    commsByLearner: groupBy(db.communications, (c) => c.learnerId),
    sessionsByCohort: groupBy(db.sessions, (s) => s.cohortId),
    assignmentsByCohort: groupBy(db.assignments, (a) => a.cohortId),
    stats: new Map(),
  };
  for (const list of idx.sessionsByCohort.values()) list.sort((a, b) => a.number - b.number);
  for (const list of idx.assignmentsByCohort.values()) list.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  for (const l of db.learners) idx.stats.set(l.id, computeLearnerStats(l, idx, db.settings));
  return idx;
}

export function computeLearnerStats(learner: Learner, idx: DerivedIndex, settings: AppSettings): LearnerStats {
  const now = idx.now;
  const t = now.getTime();
  const att = idx.attendanceByLearner.get(learner.id) ?? EMPTY;
  const subs = idx.submissionsByLearner.get(learner.id) ?? EMPTY;
  const acts = idx.activitiesByLearner.get(learner.id) ?? EMPTY;
  const tickets = idx.ticketsByLearner.get(learner.id) ?? EMPTY;
  const rs = settings.risk;
  const cs = settings.certification;

  // ── Attendance ──
  let sessionsRecorded = 0;
  let sessionsAttended = 0;
  const engagementDates: number[] = [];
  for (const a of att) {
    if (a.status === "Excused") continue;
    sessionsRecorded++;
    if (a.status === "Present" || a.status === "Late") {
      sessionsAttended++;
      engagementDates.push(new Date(a.date).getTime());
    }
  }
  const attendancePct = sessionsRecorded > 0 ? Math.round((sessionsAttended / sessionsRecorded) * 100) : null;

  // ── Assignments ──
  let completed = 0;
  let due = 0;
  let missing = 0;
  let overdue = 0;
  let pending = 0;
  const scores: number[] = [];
  const examScores: number[] = [];
  for (const s of subs) {
    const def = idx.assignmentById.get(s.assignmentId);
    const st = effectiveSubmissionStatus(s, def, now);
    if (st === "Graded" || st === "Submitted") {
      completed++;
      due++;
      if (s.submittedAt) engagementDates.push(new Date(s.submittedAt).getTime());
      if (st === "Graded" && s.score !== null) {
        scores.push(s.score);
        if (def && def.type !== "Assignment") examScores.push(s.score);
      }
    } else if (st === "Missing") {
      missing++;
      due++;
    } else if (st === "Overdue") {
      overdue++;
      due++;
    } else pending++;
  }
  const assignmentCompletionPct = due > 0 ? Math.round((completed / due) * 100) : null;
  const avgScore = average(scores);
  const examAvg = average(examScores);

  // ── Engagement ──
  for (const a of acts) if (a.engagement) engagementDates.push(new Date(a.date).getTime());
  const validDates = engagementDates.filter((d) => d <= t + DAY_MS);
  const last = validDates.length ? Math.max(...validDates) : null;
  const lastActivity = last ? new Date(last).toISOString() : null;
  const daysInactive = last ? Math.max(0, Math.floor((t - last) / DAY_MS)) : null;
  let recent = 0;
  let prior = 0;
  for (const d of validDates) {
    const age = (t - d) / DAY_MS;
    if (age <= 14) recent++;
    else if (age <= 28) prior++;
  }
  let engagementStatus: EngagementStatus;
  if (daysInactive === null) engagementStatus = "No activity";
  else if (daysInactive <= 7) engagementStatus = "Active";
  else if (daysInactive < rs.inactivityDaysHigh) engagementStatus = "Low engagement";
  else engagementStatus = "Inactive";

  const recency = daysInactive === null ? 0 : Math.max(0, 1 - daysInactive / 28);
  const engagementScore = Math.round(
    (attendancePct ?? 0) * 0.4 + (assignmentCompletionPct ?? 0) * 0.3 + recency * 100 * 0.3,
  );

  // ── Onboarding ──
  const onboardingCompleted = ONBOARDING_STEPS.filter((s) => !!learner.onboarding[s.key]).length;
  const onboardingPct = Math.round((onboardingCompleted / ONBOARDING_STEPS.length) * 100);
  const onboardingComplete = onboardingCompleted === ONBOARDING_STEPS.length;
  const enrolled = !!learner.onboarding.enrolmentConfirmation && learner.status !== "Withdrawn";

  // ── Tickets ──
  const openTickets = tickets.filter(isTicketOpen);
  const overdueTickets = openTickets.filter((tk) => new Date(tk.dueAt).getTime() < t).length;

  // ── Risk (transparent rules) ──
  const reasons: RiskReason[] = [];
  let risk: RiskLevel = "Not assessed";
  const assessable = enrolled && learner.status === "Active" && !!learner.cohortId;
  if (assessable) {
    const attApplies = attendancePct !== null && sessionsRecorded >= rs.minSessionsForAttendance;
    if (attApplies && attendancePct! < rs.highAttendanceBelow) {
      reasons.push({
        rule: "attendance_high",
        level: "High",
        detail: `Attendance ${attendancePct}% (${sessionsAttended}/${sessionsRecorded} sessions) is below the ${rs.highAttendanceBelow}% threshold`,
      });
    }
    const enrolledDays = learner.enrolmentDate ? (t - new Date(learner.enrolmentDate).getTime()) / DAY_MS : 0;
    if (daysInactive !== null && daysInactive >= rs.inactivityDaysHigh) {
      reasons.push({
        rule: "inactivity",
        level: "High",
        detail: `No learner activity for ${daysInactive} days (threshold ${rs.inactivityDaysHigh} days)`,
      });
    } else if (daysInactive === null && enrolledDays >= rs.inactivityDaysHigh) {
      reasons.push({
        rule: "inactivity",
        level: "High",
        detail: `No recorded learner activity since enrolment ${Math.floor(enrolledDays)} days ago`,
      });
    }
    if (missing >= rs.missingAssignmentsHigh) {
      reasons.push({
        rule: "missing_assignments",
        level: "High",
        detail: `${missing} missing assignments (threshold ${rs.missingAssignmentsHigh})`,
      });
    }
    if (attApplies && attendancePct! >= rs.highAttendanceBelow && attendancePct! < rs.mediumAttendanceBelow) {
      reasons.push({
        rule: "attendance_medium",
        level: "Medium",
        detail: `Attendance ${attendancePct}% is between ${rs.highAttendanceBelow}% and ${rs.mediumAttendanceBelow}%`,
      });
    }
    if (prior >= 3 && recent < prior * (rs.decliningEngagementPct / 100) && !(daysInactive !== null && daysInactive >= rs.inactivityDaysHigh)) {
      reasons.push({
        rule: "declining_engagement",
        level: "Medium",
        detail: `Engagement fell from ${prior} activities (days 15–28) to ${recent} in the last 14 days`,
      });
    }
    const lateWork = overdue + (missing < rs.missingAssignmentsHigh ? missing : 0);
    if (lateWork >= rs.overdueAssignmentsMedium && lateWork > 0 && missing < rs.missingAssignmentsHigh) {
      reasons.push({
        rule: "overdue_assignments",
        level: "Medium",
        detail: `${lateWork} overdue assignment${lateWork > 1 ? "s" : ""} awaiting submission`,
      });
    }
    risk = reasons.some((r) => r.level === "High") ? "High" : reasons.length ? "Medium" : "Low";
  }

  // ── Certification ──
  const cohort = learner.cohortId ? idx.cohortById.get(learner.cohortId) : undefined;
  const conds: CertificationCondition[] = [];
  if (cs.requireOnboardingComplete)
    conds.push({
      key: "onboarding",
      label: "Onboarding complete",
      met: onboardingComplete,
      detail: `${onboardingCompleted}/${ONBOARDING_STEPS.length} steps complete`,
    });
  conds.push({
    key: "attendance",
    label: `Attendance ≥ ${cs.minAttendance}%`,
    met: attendancePct !== null && attendancePct >= cs.minAttendance,
    detail: attendancePct === null ? "No attendance recorded" : `${attendancePct}% attendance`,
  });
  conds.push({
    key: "academic",
    label: `Assignment completion ≥ ${cs.minAssignmentCompletion}%`,
    met: assignmentCompletionPct !== null && assignmentCompletionPct >= cs.minAssignmentCompletion,
    detail:
      assignmentCompletionPct === null ? "No assignments due yet" : `${completed}/${due} due assignments submitted (${assignmentCompletionPct}%)`,
  });
  conds.push({
    key: "assessment",
    label: `Average assessment score ≥ ${cs.minAverageScore}%`,
    met: avgScore !== null && avgScore >= cs.minAverageScore,
    detail: avgScore === null ? "No graded assessments" : `Average score ${avgScore.toFixed(1)}%`,
  });
  if (cs.requireCohortCompleted)
    conds.push({
      key: "duration",
      label: "Programme duration completed",
      met: !!cohort && new Date(cohort.endDate).getTime() <= t,
      detail: cohort ? `Cohort ends ${cohort.endDate.slice(0, 10)}` : "No cohort allocated",
    });
  if (cs.requireNoOpenBlockingTickets) {
    const blocking = openTickets.filter((tk) => BLOCKING_TICKET_CATEGORIES.has(tk.category)).length;
    conds.push({
      key: "tickets",
      label: "No open payment / certification tickets",
      met: blocking === 0,
      detail: blocking === 0 ? "No blocking tickets" : `${blocking} blocking ticket${blocking > 1 ? "s" : ""} open`,
    });
  }
  const certificationEligible = assessable && conds.every((c) => c.met);
  let certificationStatus: CertificationStatus;
  if (learner.certification.issuedAt) certificationStatus = "Issued";
  else if (learner.certification.approvedAt) certificationStatus = "Approved";
  else if (certificationEligible) certificationStatus = "Eligible";
  else if (assessable) certificationStatus = "In progress";
  else certificationStatus = "Not eligible";

  // ── Lifecycle stage ──
  let stage: LifecycleStage;
  if (learner.status === "Withdrawn") stage = "Withdrawn";
  else if (learner.status === "Deferred") stage = "Deferred";
  else if (learner.certification.issuedAt) stage = "Certified";
  else if (certificationEligible || learner.certification.approvedAt) stage = "Certification ready";
  else if (scores.length > 0) stage = "Assessment";
  else if (sessionsRecorded > 0) stage = "Learning";
  else if (enrolled) stage = "Enrolled";
  else if (onboardingCompleted > 1) stage = "Onboarding";
  else stage = "Registered";

  return {
    learnerId: learner.id,
    sessionsRecorded,
    sessionsAttended,
    attendancePct,
    assignmentsTotal: subs.length,
    assignmentsCompleted: completed,
    assignmentsDue: due,
    assignmentCompletionPct,
    missingCount: missing,
    overdueCount: overdue,
    pendingCount: pending,
    averageScore: avgScore === null ? null : Math.round(avgScore * 10) / 10,
    examAverage: examAvg === null ? null : Math.round(examAvg * 10) / 10,
    lastActivity,
    daysInactive,
    recentActivityCount: recent,
    priorActivityCount: prior,
    engagementStatus,
    engagementScore,
    onboardingCompleted,
    onboardingPct,
    onboardingComplete,
    enrolled,
    openTickets: openTickets.length,
    overdueTickets,
    risk,
    riskReasons: reasons,
    recommendedAction: recommendAction(risk, reasons),
    stage,
    certificationConditions: conds,
    certificationEligible,
    certificationStatus,
  };
}

const ACTIONS: Record<string, string> = {
  inactivity: "Call the learner within 48 hours and send the inactivity follow-up; escalate to the Program Manager if there is no response within 5 days.",
  attendance_high: "Schedule a 1:1 attendance review and send the attendance warning template.",
  missing_assignments: "Agree a submission recovery plan with faculty and send an assignment reminder.",
  attendance_medium: "Send an attendance warning and monitor the next two sessions.",
  declining_engagement: "Send a check-in message to understand barriers to engagement.",
  overdue_assignments: "Send an assignment reminder with the revised deadline.",
};

export const RULE_TEMPLATE: Record<string, TemplateCategory> = {
  inactivity: "Inactivity follow-up",
  attendance_high: "Attendance warning",
  attendance_medium: "Attendance warning",
  missing_assignments: "Assignment reminder",
  overdue_assignments: "Assignment reminder",
  declining_engagement: "Inactivity follow-up",
};

export function recommendAction(risk: RiskLevel, reasons: RiskReason[]): string {
  if (risk === "Not assessed") return "Not assessed — learner is not enrolled in an active cohort.";
  if (!reasons.length) return "No action required — continue routine monitoring.";
  const order = ["inactivity", "attendance_high", "missing_assignments", "attendance_medium", "declining_engagement", "overdue_assignments"];
  const top = [...reasons].sort((a, b) => order.indexOf(a.rule) - order.indexOf(b.rule))[0]!;
  return ACTIONS[top.rule] ?? "Review learner record.";
}

export const RISK_RULE_LABELS: Record<string, string> = {
  attendance_high: "Low attendance",
  inactivity: "Inactivity",
  missing_assignments: "Missing assignments",
  attendance_medium: "Attendance at risk",
  declining_engagement: "Declining engagement",
  overdue_assignments: "Overdue assignments",
};
