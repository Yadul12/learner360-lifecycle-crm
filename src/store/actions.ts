// ─────────────────────────────────────────────────────────────────────────────
// Domain actions — the only place UI code should mutate data.
// Each action validates, writes records, and logs to the learner timeline.
// ─────────────────────────────────────────────────────────────────────────────
import { useDB } from "@/store/db";
import { useAuth } from "@/store/auth";
import { getIndex } from "@/store/derived";
import type {
  Activity,
  ActivityType,
  AssignmentDef,
  AssignmentRecord,
  AttendanceRecord,
  AttendanceStatus,
  Communication,
  CommunicationChannel,
  ID,
  Learner,
  LearnerStatus,
  MessageTemplate,
  OnboardingStepKey,
  SavedView,
  Session,
  Ticket,
  TicketCategory,
  TicketPriority,
  TicketStatus,
} from "@/types";
import { ONBOARDING_STEPS } from "@/types";
import { fullName, nextSeqId, uid } from "@/lib/utils";
import { renderTemplate } from "@/lib/templates";

type Result<T = void> = { ok: true; value: T } | { ok: false; error: string };
const ok = <T,>(value: T): Result<T> => ({ ok: true, value });
const fail = (error: string): Result<never> => ({ ok: false, error });

const nowIso = () => new Date().toISOString();
export const actor = () => useAuth.getState().user?.name ?? "System";
const S = () => useDB.getState();

function activity(learnerId: ID, type: ActivityType, description: string, engagement = false): Activity {
  return { id: uid("ACT"), learnerId, type, date: nowIso(), description, actor: engagement ? "Learner" : actor(), engagement };
}

export function logActivity(learnerId: ID, type: ActivityType, description: string, engagement = false) {
  S().insert("activities", activity(learnerId, type, description, engagement));
}

export function addNote(learnerId: ID, text: string): Result {
  if (!text.trim()) return fail("Note cannot be empty");
  logActivity(learnerId, "note", text.trim());
  return ok(undefined);
}

// ── Learners ─────────────────────────────────────────────────────────────────

export interface LearnerInput {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  dateOfBirth?: string | null;
  city?: string;
  universityId: ID;
  programId: ID;
  cohortId?: ID | null;
  ownerId?: ID | null;
  status?: LearnerStatus;
  tags?: string[];
  notes?: string;
  registrationDate?: string;
}

function buildLearner(input: LearnerInput, id: string): Learner {
  const now = nowIso();
  const reg = input.registrationDate ?? now;
  const onboarding = Object.fromEntries(ONBOARDING_STEPS.map((s) => [s.key, null])) as Learner["onboarding"];
  onboarding.registration = reg;
  return {
    id,
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    email: input.email.trim().toLowerCase(),
    phone: input.phone.trim(),
    dateOfBirth: input.dateOfBirth || null,
    city: input.city?.trim() ?? "",
    universityId: input.universityId,
    programId: input.programId,
    cohortId: null, // allocated through onboarding (requires enrolment confirmation)
    registrationDate: reg,
    enrolmentDate: null,
    status: input.status ?? "Active",
    onboarding,
    ownerId: input.ownerId ?? null,
    certification: { approvedAt: null, approvedBy: null, issuedAt: null, certificateNo: null },
    tags: input.tags ?? [],
    notes: input.notes ?? "",
    createdAt: now,
    updatedAt: now,
  };
}

export function createLearner(input: LearnerInput): Result<Learner> {
  const db = S().db;
  const id = nextSeqId(db.learners, "L", 10001);
  const learner = buildLearner(input, id);
  S().transact(
    (d) => ({
      ...d,
      learners: [learner, ...d.learners],
      activities: [activity(id, "status_change", "Learner registered in Learner360"), ...d.activities],
    }),
    { learners: { upsert: [id] } },
  );
  return ok(learner);
}

export function importLearners(inputs: LearnerInput[]): Result<number> {
  if (!inputs.length) return fail("Nothing to import");
  const db = S().db;
  let next = parseInt(nextSeqId(db.learners, "L", 10001).slice(2), 10);
  const created = inputs.map((inp) => buildLearner(inp, `L-${next++}`));
  const acts = created.map((l) => activity(l.id, "status_change", "Learner imported via CSV"));
  S().transact((d) => ({ ...d, learners: [...created, ...d.learners], activities: [...acts, ...d.activities] }), {
    learners: { upsert: created.map((l) => l.id) },
    activities: { upsert: acts.map((a) => a.id) },
  });
  return ok(created.length);
}

export function updateLearner(id: ID, patch: Partial<Learner>): Result {
  const db = S().db;
  const current = db.learners.find((l) => l.id === id);
  if (!current) return fail("Learner not found");
  const next: Learner = { ...current, ...patch, updatedAt: nowIso() };
  if (patch.email) next.email = patch.email.trim().toLowerCase();
  // Program change resets cohort if the cohort belongs to another programme
  if (patch.programId && patch.programId !== current.programId && next.cohortId) {
    const c = db.cohorts.find((x) => x.id === next.cohortId);
    if (c && c.programId !== patch.programId) {
      next.cohortId = null;
      next.onboarding = { ...next.onboarding, cohortAllocation: null };
    }
  }
  const changes: string[] = [];
  for (const k of Object.keys(patch) as (keyof Learner)[]) {
    if (k === "updatedAt" || k === "onboarding" || k === "certification") continue;
    if (JSON.stringify(current[k]) !== JSON.stringify(next[k])) changes.push(String(k));
  }
  S().transact(
    (d) => ({
      ...d,
      learners: d.learners.map((l) => (l.id === id ? next : l)),
      activities: changes.length
        ? [activity(id, "status_change", `Profile updated (${changes.join(", ")})`), ...d.activities]
        : d.activities,
    }),
    { learners: { upsert: [id] } },
  );
  return ok(undefined);
}

export function deleteLearners(ids: ID[]): Result<number> {
  const set = new Set(ids);
  const db = S().db;
  const del = <T extends { id: string; learnerId: string }>(arr: T[]) => arr.filter((r) => set.has(r.learnerId)).map((r) => r.id);
  const changed = {
    learners: { delete: ids },
    attendance: { delete: del(db.attendance) },
    submissions: { delete: del(db.submissions) },
    activities: { delete: del(db.activities) },
    tickets: { delete: del(db.tickets) },
    communications: { delete: del(db.communications) },
  };
  S().transact(
    (d) => ({
      ...d,
      learners: d.learners.filter((l) => !set.has(l.id)),
      attendance: d.attendance.filter((r) => !set.has(r.learnerId)),
      submissions: d.submissions.filter((r) => !set.has(r.learnerId)),
      activities: d.activities.filter((r) => !set.has(r.learnerId)),
      tickets: d.tickets.filter((r) => !set.has(r.learnerId)),
      communications: d.communications.filter((r) => !set.has(r.learnerId)),
    }),
    changed,
  );
  return ok(ids.length);
}

export function setLearnerStatus(ids: ID[], status: LearnerStatus, reason?: string): Result<number> {
  const set = new Set(ids);
  const acts = ids.map((id) => activity(id, "status_change", `Status changed to ${status}${reason ? ` — ${reason}` : ""}`));
  S().transact(
    (d) => ({
      ...d,
      learners: d.learners.map((l) => (set.has(l.id) ? { ...l, status, updatedAt: nowIso() } : l)),
      activities: [...acts, ...d.activities],
    }),
    { learners: { upsert: ids }, activities: { upsert: acts.map((a) => a.id) } },
  );
  return ok(ids.length);
}

export function assignOwner(ids: ID[], ownerId: ID): Result<number> {
  const db = S().db;
  const owner = db.faculty.find((f) => f.id === ownerId);
  if (!owner) return fail("Owner not found");
  const set = new Set(ids);
  const acts = ids.map((id) => activity(id, "status_change", `Follow-up owner set to ${owner.name}`));
  S().transact(
    (d) => ({
      ...d,
      learners: d.learners.map((l) => (set.has(l.id) ? { ...l, ownerId, updatedAt: nowIso() } : l)),
      activities: [...acts, ...d.activities],
    }),
    { learners: { upsert: ids }, activities: { upsert: acts.map((a) => a.id) } },
  );
  return ok(ids.length);
}

// ── Enrolment & onboarding ───────────────────────────────────────────────────

const STEP_INDEX = Object.fromEntries(ONBOARDING_STEPS.map((s, i) => [s.key, i])) as Record<OnboardingStepKey, number>;

/**
 * Complete or revert an onboarding step. Steps are sequential: a step can only be
 * completed when the previous step is complete; reverting a step also reverts later steps.
 * Completing "cohortAllocation" requires a cohortId; "welcomeCommunication" logs a simulated welcome email.
 */
export function setOnboardingStep(learnerId: ID, step: OnboardingStepKey, done: boolean, opts?: { cohortId?: ID }): Result {
  const db = S().db;
  const l = db.learners.find((x) => x.id === learnerId);
  if (!l) return fail("Learner not found");
  if (l.status === "Withdrawn") return fail("Learner has withdrawn — reactivate before changing onboarding");
  const i = STEP_INDEX[step];
  const onboarding = { ...l.onboarding };
  let cohortId = l.cohortId;
  let enrolmentDate = l.enrolmentDate;
  const acts: Activity[] = [];
  const comms: Communication[] = [];
  const label = ONBOARDING_STEPS[i]!.label;
  if (done) {
    if (onboarding[step]) return ok(undefined);
    if (i > 0 && !onboarding[ONBOARDING_STEPS[i - 1]!.key]) return fail(`Complete "${ONBOARDING_STEPS[i - 1]!.label}" first`);
    if (step === "cohortAllocation") {
      const target = opts?.cohortId ?? cohortId;
      if (!target) return fail("Select a cohort to allocate");
      const cohort = db.cohorts.find((c) => c.id === target);
      if (!cohort) return fail("Cohort not found");
      if (cohort.programId !== l.programId) return fail("Cohort belongs to a different programme");
      cohortId = target;
      acts.push(activity(learnerId, "onboarding", `Allocated to cohort ${cohort.name}`));
    }
    onboarding[step] = nowIso();
    if (step === "enrolmentConfirmation") enrolmentDate = onboarding[step];
    if (step === "welcomeCommunication") {
      const tpl = db.templates.find((t) => t.category === "Welcome");
      if (tpl) {
        const idx = getIndex(db);
        const tmp = { ...l, cohortId };
        comms.push({
          id: uid("COM"),
          learnerId,
          channel: tpl.channel,
          direction: "Outbound",
          templateId: tpl.id,
          subject: renderTemplate(tpl.subject, tmp, idx, db),
          body: renderTemplate(tpl.body, tmp, idx, db),
          sentAt: nowIso(),
          sentBy: actor(),
          mode: "simulated",
        });
      }
    }
    acts.push(activity(learnerId, "onboarding", `Onboarding step completed: ${label}`));
  } else {
    if (step === "registration") return fail("Registration cannot be reverted");
    for (let k = i; k < ONBOARDING_STEPS.length; k++) onboarding[ONBOARDING_STEPS[k]!.key] = null;
    if (i <= STEP_INDEX.enrolmentConfirmation) enrolmentDate = null;
    if (i <= STEP_INDEX.cohortAllocation) cohortId = null;
    acts.push(activity(learnerId, "onboarding", `Onboarding step reverted: ${label}`));
  }
  S().transact(
    (d) => ({
      ...d,
      learners: d.learners.map((x) => (x.id === learnerId ? { ...x, onboarding, cohortId, enrolmentDate, updatedAt: nowIso() } : x)),
      activities: [...acts, ...d.activities],
      communications: [...comms, ...d.communications],
    }),
    { learners: { upsert: [learnerId] }, activities: { upsert: acts.map((a) => a.id) }, communications: { upsert: comms.map((c) => c.id) } },
  );
  return ok(undefined);
}

/** Complete every outstanding step up to and including `step` (bulk "advance"). */
export function advanceOnboarding(learnerIds: ID[], step: OnboardingStepKey, cohortId?: ID): { done: number; errors: string[] } {
  let done = 0;
  const errors: string[] = [];
  for (const id of learnerIds) {
    let failed = false;
    for (let k = 0; k <= STEP_INDEX[step]; k++) {
      const key = ONBOARDING_STEPS[k]!.key;
      const l = S().db.learners.find((x) => x.id === id);
      if (!l || l.onboarding[key]) continue;
      let cid = cohortId;
      if (key === "cohortAllocation" && !cid && !l.cohortId) {
        // default: the programme's cohort with the latest start date
        const c = [...S().db.cohorts].filter((c) => c.programId === l.programId).sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
        cid = c?.id;
      }
      const r = setOnboardingStep(id, key, true, { cohortId: cid });
      if (!r.ok) {
        errors.push(`${id}: ${r.error}`);
        failed = true;
        break;
      }
    }
    if (!failed) done++;
  }
  return { done, errors };
}

export function allocateCohort(learnerId: ID, cohortId: ID): Result {
  const l = S().db.learners.find((x) => x.id === learnerId);
  if (!l) return fail("Learner not found");
  if (l.onboarding.cohortAllocation) {
    // re-allocation (cohort transfer)
    const cohort = S().db.cohorts.find((c) => c.id === cohortId);
    if (!cohort || cohort.programId !== l.programId) return fail("Cohort must belong to the learner's programme");
    S().transact(
      (d) => ({
        ...d,
        learners: d.learners.map((x) => (x.id === learnerId ? { ...x, cohortId, updatedAt: nowIso() } : x)),
        activities: [activity(learnerId, "onboarding", `Transferred to cohort ${cohort.name}`), ...d.activities],
      }),
      { learners: { upsert: [learnerId] } },
    );
    return ok(undefined);
  }
  return setOnboardingStep(learnerId, "cohortAllocation", true, { cohortId });
}

// ── Attendance ───────────────────────────────────────────────────────────────

export function markAttendance(sessionId: ID, entries: { learnerId: ID; status: AttendanceStatus | null }[]): Result<number> {
  const db = S().db;
  const session = db.sessions.find((s) => s.id === sessionId);
  if (!session) return fail("Session not found");
  const existing = new Map(db.attendance.filter((a) => a.sessionId === sessionId).map((a) => [a.learnerId, a]));
  const upserts: AttendanceRecord[] = [];
  const deletes: ID[] = [];
  const acts: Activity[] = [];
  for (const e of entries) {
    const cur = existing.get(e.learnerId);
    if (e.status === null) {
      if (cur) deletes.push(cur.id);
      continue;
    }
    if (cur && cur.status === e.status) continue;
    upserts.push(
      cur
        ? { ...cur, status: e.status, markedBy: useAuth.getState().user?.staffId ?? null }
        : {
            id: uid("A"),
            learnerId: e.learnerId,
            cohortId: session.cohortId,
            sessionId,
            date: session.date,
            status: e.status,
            markedBy: useAuth.getState().user?.staffId ?? null,
          },
    );
    acts.push(activity(e.learnerId, "attendance", `Attendance for ${session.title} marked ${e.status}`));
  }
  const upIds = new Set(upserts.map((u) => u.id));
  const delIds = new Set(deletes);
  S().transact(
    (d) => ({
      ...d,
      attendance: [...upserts.filter((u) => !existing.get(u.learnerId)), ...d.attendance.filter((a) => !delIds.has(a.id)).map((a) => (upIds.has(a.id) ? upserts.find((u) => u.id === a.id)! : a))],
      activities: [...acts, ...d.activities],
    }),
    { attendance: { upsert: [...upIds], delete: deletes }, activities: { upsert: acts.map((a) => a.id) } },
  );
  return ok(upserts.length + deletes.length);
}

export function createSession(input: { cohortId: ID; title: string; date: string; facultyId: ID }): Result<Session> {
  if (!input.title.trim()) return fail("Session title is required");
  const db = S().db;
  const number = db.sessions.filter((s) => s.cohortId === input.cohortId).reduce((m, s) => Math.max(m, s.number), 0) + 1;
  const session: Session = { id: nextSeqId(db.sessions, "S", 1).replace(/^S-(\d+)$/, (_, n: string) => `S-${n.padStart(4, "0")}`), number, ...input, title: input.title.trim() };
  S().insert("sessions", session);
  return ok(session);
}

// ── Assignments & assessments ────────────────────────────────────────────────

export function createAssignment(input: Omit<AssignmentDef, "id">, createRecords = true): Result<AssignmentDef> {
  if (!input.title.trim()) return fail("Title is required");
  const db = S().db;
  const def: AssignmentDef = { ...input, id: nextSeqId(db.assignments, "AS", 1).replace(/^AS-(\d+)$/, (_, n: string) => `AS-${n.padStart(3, "0")}`) };
  const records: AssignmentRecord[] = createRecords
    ? db.learners
        .filter((l) => l.cohortId === input.cohortId && l.status === "Active")
        .map((l) => ({ id: uid("SB"), learnerId: l.id, assignmentId: def.id, cohortId: input.cohortId, status: "Pending", submittedAt: null, score: null, feedback: "" }))
    : [];
  S().transact((d) => ({ ...d, assignments: [...d.assignments, def], submissions: [...records, ...d.submissions] }), {
    assignments: { upsert: [def.id] },
    submissions: { upsert: records.map((r) => r.id) },
  });
  return ok(def);
}

/** Create or update a learner's record for an assignment. */
export function saveSubmission(
  learnerId: ID,
  assignmentId: ID,
  patch: { status: AssignmentRecord["status"]; score?: number | null; feedback?: string; submittedAt?: string | null },
): Result {
  const db = S().db;
  const def = db.assignments.find((a) => a.id === assignmentId);
  if (!def) return fail("Assignment not found");
  if (patch.status === "Graded") {
    if (patch.score === null || patch.score === undefined || Number.isNaN(patch.score)) return fail("A score is required to grade");
    if (patch.score < 0 || patch.score > 100) return fail("Score must be between 0 and 100");
  }
  const cur = db.submissions.find((s) => s.learnerId === learnerId && s.assignmentId === assignmentId);
  const submittedAt =
    patch.status === "Submitted" || patch.status === "Graded" ? patch.submittedAt ?? cur?.submittedAt ?? nowIso() : null;
  const rec: AssignmentRecord = {
    id: cur?.id ?? uid("SB"),
    learnerId,
    assignmentId,
    cohortId: def.cohortId,
    status: patch.status,
    submittedAt,
    score: patch.status === "Graded" ? patch.score! : null,
    feedback: patch.feedback ?? cur?.feedback ?? "",
  };
  const act = activity(learnerId, "submission", `${def.title}: ${patch.status}${rec.score !== null ? ` (${rec.score}%)` : ""}`);
  S().transact(
    (d) => ({
      ...d,
      submissions: cur ? d.submissions.map((s) => (s.id === cur.id ? rec : s)) : [rec, ...d.submissions],
      activities: [act, ...d.activities],
    }),
    { submissions: { upsert: [rec.id] }, activities: { upsert: [act.id] } },
  );
  return ok(undefined);
}

// ── Support tickets ──────────────────────────────────────────────────────────

export interface TicketInput {
  learnerId: ID;
  category: TicketCategory;
  subject: string;
  description: string;
  priority: TicketPriority;
  ownerId: ID | null;
  dueAt?: string;
}

export function createTicket(input: TicketInput): Result<Ticket> {
  if (!input.subject.trim()) return fail("Subject is required");
  if (!input.description.trim()) return fail("Description is required");
  const db = S().db;
  if (!db.learners.some((l) => l.id === input.learnerId)) return fail("Select a valid learner");
  const created = new Date();
  const dueAt = input.dueAt ?? new Date(created.getTime() + db.settings.sla[input.priority] * 3600_000).toISOString();
  const owner = input.ownerId ? db.faculty.find((f) => f.id === input.ownerId) : null;
  const ticket: Ticket = {
    id: nextSeqId(db.tickets, "TCK", 1001),
    ...input,
    subject: input.subject.trim(),
    description: input.description.trim(),
    createdAt: created.toISOString(),
    dueAt,
    status: "Open",
    escalationLevel: 0,
    resolutionNotes: "",
    resolvedAt: null,
    history: [
      { date: created.toISOString(), action: "Ticket created", by: actor() },
      ...(owner ? [{ date: created.toISOString(), action: `Assigned to ${owner.name}`, by: actor() }] : []),
    ],
  };
  const act = activity(input.learnerId, "ticket", `Ticket ${ticket.id} opened: ${ticket.subject}`);
  S().transact((d) => ({ ...d, tickets: [ticket, ...d.tickets], activities: [act, ...d.activities] }), {
    tickets: { upsert: [ticket.id] },
    activities: { upsert: [act.id] },
  });
  return ok(ticket);
}

function patchTicket(id: ID, fn: (t: Ticket) => Ticket, timeline?: string): Result {
  const db = S().db;
  const t = db.tickets.find((x) => x.id === id);
  if (!t) return fail("Ticket not found");
  const next = fn(t);
  const act = timeline ? activity(t.learnerId, "ticket", timeline) : null;
  S().transact(
    (d) => ({ ...d, tickets: d.tickets.map((x) => (x.id === id ? next : x)), activities: act ? [act, ...d.activities] : d.activities }),
    { tickets: { upsert: [id] }, ...(act ? { activities: { upsert: [act.id] } } : {}) },
  );
  return ok(undefined);
}

export function assignTicket(id: ID, ownerId: ID | null): Result {
  const owner = ownerId ? S().db.faculty.find((f) => f.id === ownerId) : null;
  return patchTicket(id, (t) => ({
    ...t,
    ownerId,
    history: [...t.history, { date: nowIso(), action: owner ? `Assigned to ${owner.name}` : "Unassigned", by: actor() }],
  }));
}

export function changeTicketStatus(id: ID, status: TicketStatus, note?: string): Result {
  const t = S().db.tickets.find((x) => x.id === id);
  if (!t) return fail("Ticket not found");
  if ((status === "Resolved" || status === "Closed") && !t.resolutionNotes && !note?.trim()) return fail("Resolution notes are required to resolve a ticket");
  return patchTicket(
    id,
    (tk) => ({
      ...tk,
      status,
      resolutionNotes: status === "Resolved" || status === "Closed" ? note?.trim() || tk.resolutionNotes : tk.resolutionNotes,
      resolvedAt: status === "Resolved" || status === "Closed" ? tk.resolvedAt ?? nowIso() : null,
      history: [...tk.history, { date: nowIso(), action: `Status changed to ${status}`, by: actor(), note: note?.trim() || undefined }],
    }),
    `Ticket ${id} status: ${status}`,
  );
}

export function resolveTicket(id: ID, notes: string): Result {
  if (!notes.trim()) return fail("Resolution notes are required");
  return changeTicketStatus(id, "Resolved", notes);
}

export function escalateTicket(id: ID, note: string, newOwnerId?: ID | null): Result {
  const owner = newOwnerId ? S().db.faculty.find((f) => f.id === newOwnerId) : null;
  return patchTicket(
    id,
    (t) => ({
      ...t,
      status: "Escalated",
      escalationLevel: t.escalationLevel + 1,
      priority: t.priority === "Low" ? "Medium" : t.priority === "Medium" ? "High" : t.priority === "High" ? "Urgent" : "Urgent",
      ownerId: owner ? owner.id : t.ownerId,
      history: [
        ...t.history,
        { date: nowIso(), action: `Escalated (level ${t.escalationLevel + 1})${owner ? ` to ${owner.name}` : ""}`, by: actor(), note: note.trim() || undefined },
      ],
    }),
    `Ticket ${id} escalated`,
  );
}

export function addTicketComment(id: ID, note: string): Result {
  if (!note.trim()) return fail("Comment cannot be empty");
  return patchTicket(id, (t) => ({ ...t, history: [...t.history, { date: nowIso(), action: "Comment added", by: actor(), note: note.trim() }] }));
}

export function updateTicketFields(id: ID, patch: Partial<Pick<Ticket, "category" | "priority" | "subject" | "description" | "dueAt">>): Result {
  return patchTicket(id, (t) => ({
    ...t,
    ...patch,
    history: [...t.history, { date: nowIso(), action: `Updated ${Object.keys(patch).join(", ")}`, by: actor() }],
  }));
}

export function deleteTicket(id: ID): Result {
  S().remove("tickets", [id]);
  return ok(undefined);
}

// ── Communication centre ─────────────────────────────────────────────────────

export interface SendInput {
  learnerIds: ID[];
  channel: CommunicationChannel;
  templateId: ID | null;
  subject: string;
  body: string;
}

/**
 * Prepare & send communications. No email provider is configured, so every
 * message is stored with mode "simulated" and is clearly labelled as such.
 */
export function sendCommunication(input: SendInput): Result<number> {
  if (!input.learnerIds.length) return fail("Select at least one recipient");
  if (!input.body.trim()) return fail("Message body is required");
  const db = S().db;
  const idx = getIndex(db);
  const comms: Communication[] = [];
  const acts: Activity[] = [];
  const tpl = input.templateId ? db.templates.find((t) => t.id === input.templateId) : undefined;
  const welcomeIds: ID[] = [];
  for (const id of input.learnerIds) {
    const l = idx.learnerById.get(id);
    if (!l) continue;
    const c: Communication = {
      id: uid("COM"),
      learnerId: id,
      channel: input.channel,
      direction: "Outbound",
      templateId: input.templateId,
      subject: renderTemplate(input.subject, l, idx, db),
      body: renderTemplate(input.body, l, idx, db),
      sentAt: nowIso(),
      sentBy: actor(),
      mode: "simulated",
    };
    comms.push(c);
    acts.push(activity(id, "communication", `${input.channel} prepared (simulated): ${c.subject}`));
    if (tpl?.category === "Welcome" && !l.onboarding.welcomeCommunication && l.onboarding.cohortAllocation) welcomeIds.push(id);
  }
  const welcomeSet = new Set(welcomeIds);
  S().transact(
    (d) => ({
      ...d,
      communications: [...comms, ...d.communications],
      activities: [...acts, ...d.activities],
      learners: welcomeIds.length
        ? d.learners.map((l) => (welcomeSet.has(l.id) ? { ...l, onboarding: { ...l.onboarding, welcomeCommunication: nowIso() }, updatedAt: nowIso() } : l))
        : d.learners,
    }),
    { communications: { upsert: comms.map((c) => c.id) }, activities: { upsert: acts.map((a) => a.id) }, learners: { upsert: welcomeIds } },
  );
  return ok(comms.length);
}

export function logInteraction(input: {
  learnerId: ID;
  channel: CommunicationChannel;
  direction: "Outbound" | "Inbound";
  subject: string;
  body: string;
  outcome?: string;
}): Result<Communication> {
  if (!input.subject.trim()) return fail("Subject is required");
  const c: Communication = { id: uid("COM"), templateId: null, sentAt: nowIso(), sentBy: actor(), mode: "recorded", ...input };
  const act = activity(input.learnerId, "communication", `${input.direction} ${input.channel.toLowerCase()} recorded: ${input.subject}`);
  S().transact((d) => ({ ...d, communications: [c, ...d.communications], activities: [act, ...d.activities] }), {
    communications: { upsert: [c.id] },
    activities: { upsert: [act.id] },
  });
  return ok(c);
}

export function saveTemplate(tpl: Omit<MessageTemplate, "id" | "updatedAt"> & { id?: ID }): Result<MessageTemplate> {
  if (!tpl.name.trim()) return fail("Template name is required");
  if (!tpl.body.trim()) return fail("Template body is required");
  const db = S().db;
  if (tpl.id && db.templates.some((t) => t.id === tpl.id)) {
    const next = { ...(tpl as MessageTemplate), updatedAt: nowIso() };
    S().update("templates", tpl.id, next);
    return ok(next);
  }
  const created: MessageTemplate = { ...tpl, id: nextSeqId(db.templates, "TPL", 1).replace(/^TPL-(\d)$/, "TPL-0$1"), updatedAt: nowIso() };
  S().insert("templates", created);
  return ok(created);
}

export function deleteTemplate(id: ID): Result {
  S().remove("templates", [id]);
  return ok(undefined);
}

// ── Certification ────────────────────────────────────────────────────────────

export function approveCertification(ids: ID[]): Result<number> {
  const db = S().db;
  const idx = getIndex(db);
  const eligible = ids.filter((id) => idx.stats.get(id)?.certificationStatus === "Eligible");
  if (!eligible.length) return fail("None of the selected learners are eligible for approval");
  const set = new Set(eligible);
  const staff = useAuth.getState().user?.staffId ?? null;
  const acts = eligible.map((id) => activity(id, "certification", "Certification approved"));
  S().transact(
    (d) => ({
      ...d,
      learners: d.learners.map((l) =>
        set.has(l.id) ? { ...l, certification: { ...l.certification, approvedAt: nowIso(), approvedBy: staff }, updatedAt: nowIso() } : l,
      ),
      activities: [...acts, ...d.activities],
    }),
    { learners: { upsert: eligible }, activities: { upsert: acts.map((a) => a.id) } },
  );
  return ok(eligible.length);
}

export function issueCertificates(ids: ID[]): Result<number> {
  const db = S().db;
  const approved = db.learners.filter((l) => ids.includes(l.id) && l.certification.approvedAt && !l.certification.issuedAt);
  if (!approved.length) return fail("Only approved learners can be issued a certificate");
  let seq = db.learners.filter((l) => l.certification.certificateNo).length + 1;
  const year = new Date().getFullYear();
  const numbers = new Map(approved.map((l) => [l.id, `L360-${year}-${String(seq++).padStart(5, "0")}`]));
  const acts = approved.map((l) => activity(l.id, "certification", `Certificate issued (${numbers.get(l.id)})`));
  S().transact(
    (d) => ({
      ...d,
      learners: d.learners.map((l) =>
        numbers.has(l.id) ? { ...l, certification: { ...l.certification, issuedAt: nowIso(), certificateNo: numbers.get(l.id)! }, updatedAt: nowIso() } : l,
      ),
      activities: [...acts, ...d.activities],
    }),
    { learners: { upsert: approved.map((l) => l.id) }, activities: { upsert: acts.map((a) => a.id) } },
  );
  return ok(approved.length);
}

export function revokeCertification(id: ID, reason: string): Result {
  const act = activity(id, "certification", `Certification approval revoked${reason ? ` — ${reason}` : ""}`);
  S().transact(
    (d) => ({
      ...d,
      learners: d.learners.map((l) =>
        l.id === id ? { ...l, certification: { approvedAt: null, approvedBy: null, issuedAt: null, certificateNo: null }, updatedAt: nowIso() } : l,
      ),
      activities: [act, ...d.activities],
    }),
    { learners: { upsert: [id] }, activities: { upsert: [act.id] } },
  );
  return ok(undefined);
}

// ── Saved views ──────────────────────────────────────────────────────────────

export function saveView(page: string, name: string, filters: Record<string, string>): Result<SavedView> {
  if (!name.trim()) return fail("View name is required");
  const view: SavedView = { id: uid("VIEW"), page, name: name.trim(), filters, createdAt: nowIso() };
  S().insert("savedViews", view);
  return ok(view);
}

export function deleteView(id: ID): Result {
  S().remove("savedViews", [id]);
  return ok(undefined);
}

export { fullName };
