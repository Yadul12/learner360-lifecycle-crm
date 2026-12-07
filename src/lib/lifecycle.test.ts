import { beforeEach, describe, expect, it } from "vitest";
import { generateSeed } from "@/data/seed";
import { useDB } from "@/store/db";
import { getIndex } from "@/store/derived";
import {
  advanceOnboarding,
  approveCertification,
  assignTicket,
  createLearner,
  createTicket,
  escalateTicket,
  importLearners,
  issueCertificates,
  logActivity,
  markAttendance,
  resolveTicket,
  saveSubmission,
  sendCommunication,
  setOnboardingStep,
} from "@/store/actions";
import { parseLearnerCsv } from "@/lib/csvImport";

describe("end-to-end learner lifecycle", () => {
  beforeEach(() => {
    const seeded = generateSeed(new Date());
    useDB.setState({ db: seeded, ready: true, mode: "demo" });
  });

  it("walks a learner from Registration → Enrolment → Cohort → Attendance → Assignments → Risk → Ticket → Certification", () => {
    const db0 = useDB.getState().db;
    // Pick a cohort whose end date has already passed (so certification duration requirement can be satisfied)
    const completedCohort = db0.cohorts.find((c) => new Date(c.endDate).getTime() <= Date.now()) ?? db0.cohorts[0]!;
    const prog = db0.programs.find((p) => p.id === completedCohort.programId)!;

    // 1. Learner creation
    const created = createLearner({
      firstName: "Priya",
      lastName: "Subramanian",
      email: "priya.subramanian.qa@example.com",
      phone: "+91 98450 99887",
      universityId: prog.universityId,
      programId: prog.id,
      city: "Bengaluru",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const lid = created.value.id;

    let stats = getIndex(useDB.getState().db).stats.get(lid)!;
    expect(stats.stage).toBe("Registered");
    expect(stats.onboardingCompleted).toBe(1);
    expect(stats.enrolled).toBe(false);

    // Sequential onboarding enforcement: cannot jump directly to enrolmentConfirmation
    const skipAttempt = setOnboardingStep(lid, "enrolmentConfirmation", true);
    expect(skipAttempt.ok).toBe(false);

    // 2. Complete onboarding through Cohort allocation and LMS access
    const adv = advanceOnboarding([lid], "lmsAccess", completedCohort.id);
    expect(adv.done).toBe(1);
    expect(adv.errors).toHaveLength(0);

    const learnerAfterOnb = useDB.getState().db.learners.find((l) => l.id === lid)!;
    expect(learnerAfterOnb.cohortId).toBe(completedCohort.id);
    expect(learnerAfterOnb.enrolmentDate).toBeTruthy();

    stats = getIndex(useDB.getState().db).stats.get(lid)!;
    expect(stats.onboardingComplete).toBe(true);
    expect(stats.enrolled).toBe(true);

    // 3. Attendance updates -> trigger High risk when below 60%
    const sessions = useDB.getState().db.sessions.filter((s) => s.cohortId === completedCohort.id).slice(0, 4);
    markAttendance(sessions[0]!.id, [{ learnerId: lid, status: "Absent" }]);
    markAttendance(sessions[1]!.id, [{ learnerId: lid, status: "Absent" }]);
    markAttendance(sessions[2]!.id, [{ learnerId: lid, status: "Present" }]);
    markAttendance(sessions[3]!.id, [{ learnerId: lid, status: "Absent" }]);

    stats = getIndex(useDB.getState().db).stats.get(lid)!;
    expect(stats.attendancePct).toBe(25);
    expect(stats.risk).toBe("High");
    expect(stats.riskReasons.some((r) => r.rule === "attendance_high")).toBe(true);

    // Recover attendance to 100% -> High risk attendance rule clears
    for (const s of sessions) markAttendance(s.id, [{ learnerId: lid, status: "Present" }]);
    logActivity(lid, "lms_login", "Logged in to review sessions", true);

    stats = getIndex(useDB.getState().db).stats.get(lid)!;
    expect(stats.attendancePct).toBe(100);
    expect(stats.risk).toBe("Low");

    // 4. Assignment updates & grading
    const defs = useDB.getState().db.assignments.filter((a) => a.cohortId === completedCohort.id);
    for (const a of defs) {
      const res = saveSubmission(lid, a.id, { status: "Graded", score: 86, feedback: "Excellent work" });
      expect(res.ok).toBe(true);
    }

    stats = getIndex(useDB.getState().db).stats.get(lid)!;
    expect(stats.assignmentCompletionPct).toBe(100);
    expect(stats.averageScore).toBe(86);

    // 5. Support ticket lifecycle — blocking ticket prevents certification until resolved
    const tRes = createTicket({
      learnerId: lid,
      category: "Payment status",
      subject: "Fee receipt pending",
      description: "Need final instalment receipt before certification",
      priority: "High",
      ownerId: null,
    });
    expect(tRes.ok).toBe(true);
    if (!tRes.ok) return;
    const tid = tRes.value.id;

    // While payment ticket is open, certification is blocked
    stats = getIndex(useDB.getState().db).stats.get(lid)!;
    expect(stats.certificationEligible).toBe(false);

    assignTicket(tid, "F-019");
    escalateTicket(tid, "Needs finance sign-off", "F-001");
    // Resolving requires resolution notes
    expect(resolveTicket(tid, "   ").ok).toBe(false);
    expect(resolveTicket(tid, "Finance issued receipt and cleared dues.").ok).toBe(true);

    // 6. Certification eligibility -> Approval -> Issuance
    // Ensure cohort endDate check passes regardless of seed cohort timing
    useDB.getState().updateSettings({
      certification: { ...useDB.getState().db.settings.certification, requireCohortCompleted: false },
    });
    stats = getIndex(useDB.getState().db).stats.get(lid)!;
    expect(stats.certificationEligible).toBe(true);
    expect(stats.certificationStatus).toBe("Eligible");

    expect(approveCertification([lid]).ok).toBe(true);
    stats = getIndex(useDB.getState().db).stats.get(lid)!;
    expect(stats.certificationStatus).toBe("Approved");

    expect(issueCertificates([lid]).ok).toBe(true);
    stats = getIndex(useDB.getState().db).stats.get(lid)!;
    expect(stats.certificationStatus).toBe("Issued");
    expect(stats.stage).toBe("Certified");

    // 7. Communication simulation
    const comm = sendCommunication({
      learnerIds: [lid],
      channel: "Email",
      templateId: "TPL-05",
      subject: "Congratulations {{firstName}}",
      body: "You completed {{program}} with {{attendance}} attendance.",
    });
    expect(comm.ok).toBe(true);
    const logged = useDB.getState().db.communications[0]!;
    expect(logged.mode).toBe("simulated");
    expect(logged.subject).toContain("Priya");
  });

  it("detects duplicate learners during CSV import and imports valid rows", () => {
    const db = useDB.getState().db;
    const existing = db.learners[0]!;
    const prog = db.programs[0]!;
    const uni = db.universities.find((u) => u.id === prog.universityId)!;

    const csv = [
      "first_name,last_name,email,phone,university,program,city",
      `New,Student,new.student.csv@example.com,+91 98111 22334,${uni.shortName},${prog.code},Pune`,
      `Dup,Existing,${existing.email},+91 98222 33445,${uni.shortName},${prog.code},Pune`,
      `Dup,InFile,new.student.csv@example.com,+91 98333 44556,${uni.shortName},${prog.code},Pune`,
      `Bad,Row,not-an-email,123,${uni.shortName},${prog.code},Pune`,
    ].join("\n");

    const parsed = parseLearnerCsv(csv, db);
    expect(parsed.filter((r) => r.status === "valid")).toHaveLength(1);
    expect(parsed.filter((r) => r.status === "duplicate")).toHaveLength(2);
    expect(parsed.filter((r) => r.status === "error")).toHaveLength(1);

    const before = db.learners.length;
    const imp = importLearners(parsed.filter((r) => r.status === "valid").map((r) => r.input!));
    expect(imp.ok).toBe(true);
    expect(useDB.getState().db.learners.length).toBe(before + 1);
  });

  it("recalculates risk classifications immediately when thresholds change", () => {
    const db = useDB.getState().db;
    const beforeHigh = [...getIndex(db).stats.values()].filter((s) => s.risk === "High").length;
    useDB.getState().updateSettings({
      risk: { ...db.settings.risk, highAttendanceBelow: 85, mediumAttendanceBelow: 92 },
    });
    const afterHigh = [...getIndex(useDB.getState().db).stats.values()].filter((s) => s.risk === "High").length;
    expect(afterHigh).toBeGreaterThan(beforeHigh);
  });
});
