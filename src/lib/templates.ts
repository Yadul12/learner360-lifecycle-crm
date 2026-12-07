import type { Database, Learner } from "@/types";
import type { DerivedIndex } from "@/lib/derive";
import { fullName, fillTemplate, pct } from "@/lib/utils";

/** Variables available in message templates, computed from live learner data. */
export function templateVars(learner: Learner, idx: DerivedIndex, db: Database): Record<string, string> {
  const s = idx.stats.get(learner.id);
  const program = idx.programById.get(learner.programId);
  const university = idx.universityById.get(learner.universityId);
  const cohort = learner.cohortId ? idx.cohortById.get(learner.cohortId) : undefined;
  const owner = learner.ownerId ? idx.facultyById.get(learner.ownerId) : undefined;
  return {
    firstName: learner.firstName,
    lastName: learner.lastName,
    fullName: fullName(learner),
    email: learner.email,
    program: program?.name ?? "your programme",
    university: university?.name ?? "",
    cohort: cohort?.name ?? "your cohort",
    owner: owner?.name ?? "the Learner Success Team",
    attendance: pct(s?.attendancePct ?? null),
    completion: pct(s?.assignmentCompletionPct ?? null),
    outstanding: String((s?.missingCount ?? 0) + (s?.overdueCount ?? 0)),
    daysInactive: s?.daysInactive === null || s?.daysInactive === undefined ? "several" : String(s.daysInactive),
    minAttendance: `${db.settings.certification.minAttendance}%`,
    averageScore: pct(s?.averageScore ?? null, 1),
  };
}

export const TEMPLATE_VARIABLES = [
  "firstName",
  "lastName",
  "fullName",
  "program",
  "university",
  "cohort",
  "owner",
  "attendance",
  "completion",
  "outstanding",
  "daysInactive",
  "minAttendance",
  "averageScore",
];

export function renderTemplate(text: string, learner: Learner, idx: DerivedIndex, db: Database) {
  return fillTemplate(text, templateVars(learner, idx, db));
}
