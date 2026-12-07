import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Award,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  Edit,
  LifeBuoy,
  Mail,
  MapPin,
  Phone,
  Plus,
  Printer,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { ONBOARDING_STEPS, type AttendanceStatus, type OnboardingStepKey } from "@/types";
import { useData } from "@/store/derived";
import {
  addNote,
  allocateCohort,
  approveCertification,
  assignOwner,
  deleteLearners,
  issueCertificates,
  logActivity,
  markAttendance,
  revokeCertification,
  saveSubmission,
  setLearnerStatus,
  setOnboardingStep,
} from "@/store/actions";
import { effectiveSubmissionStatus, isTicketOverdue, RISK_RULE_LABELS, RULE_TEMPLATE } from "@/lib/derive";
import { fmtDate, fmtDateTime, fmtRelative, fullName, initials, pct } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/controls";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog, EmptyState } from "@/components/shared/common";
import {
  AttendanceBadge,
  CertBadge,
  DeliveryBadge,
  EngagementBadge,
  LearnerStatusBadge,
  PriorityBadge,
  RiskBadge,
  StageBadge,
  SubmissionBadge,
  TicketStatusBadge,
} from "@/components/shared/status-badges";
import { LearnerFormModal } from "@/components/modals/LearnerFormModal";
import { ComposeMessageModal } from "@/components/modals/ComposeMessageModal";
import { TicketFormModal } from "@/components/modals/TicketFormModal";

export function LearnerProfilePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { db, idx } = useData();

  const learner = id ? idx.learnerById.get(id) : undefined;
  const stats = learner ? idx.stats.get(learner.id) : undefined;

  const [editOpen, setEditOpen] = useState(false);
  const [msgOpen, setMsgOpen] = useState(false);
  const [msgCat, setMsgCat] = useState<ReturnType<() => typeof RULE_TEMPLATE[string]> | undefined>(undefined);
  const [ticketOpen, setTicketOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [noteText, setNoteText] = useState("");
  const [selectedCohortId, setSelectedCohortId] = useState<string>("");
  const [certModalOpen, setCertModalOpen] = useState(false);

  // Inline assignment edit modal
  const [gradeTarget, setGradeTarget] = useState<{
    assignmentId: string;
    title: string;
    status: "Pending" | "Submitted" | "Graded" | "Missing";
    score: string;
    feedback: string;
  } | null>(null);

  const programCohorts = useMemo(
    () => (learner ? db.cohorts.filter((c) => c.programId === learner.programId) : []),
    [db.cohorts, learner],
  );
  const staff = useMemo(
    () => db.faculty.filter((f) => f.role === "Learner Success Coordinator" || f.role === "Program Manager"),
    [db.faculty],
  );

  if (!learner || !stats) {
    return (
      <Card className="p-8">
        <EmptyState
          icon={<AlertTriangle className="h-5 w-5" />}
          title="Learner record not found"
          description={`No learner with ID "${id}" exists in the current workspace.`}
          action={
            <Button variant="outline" onClick={() => navigate("/learners")}>
              <ArrowLeft className="h-4 w-4" /> Back to directory
            </Button>
          }
        />
      </Card>
    );
  }

  const university = idx.universityById.get(learner.universityId);
  const program = idx.programById.get(learner.programId);
  const cohort = learner.cohortId ? idx.cohortById.get(learner.cohortId) : null;
  const owner = learner.ownerId ? idx.facultyById.get(learner.ownerId) : null;

  const cohortSessions = learner.cohortId ? idx.sessionsByCohort.get(learner.cohortId) ?? [] : [];
  const attendanceMap = new Map((idx.attendanceByLearner.get(learner.id) ?? []).map((a) => [a.sessionId, a]));

  const cohortAssignments = learner.cohortId ? idx.assignmentsByCohort.get(learner.cohortId) ?? [] : [];
  const submissionMap = new Map((idx.submissionsByLearner.get(learner.id) ?? []).map((s) => [s.assignmentId, s]));

  const activities = [...(idx.activitiesByLearner.get(learner.id) ?? [])].sort((a, b) => b.date.localeCompare(a.date));
  const tickets = [...(idx.ticketsByLearner.get(learner.id) ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const comms = [...(idx.commsByLearner.get(learner.id) ?? [])].sort((a, b) => b.sentAt.localeCompare(a.sentAt));

  function handleStepToggle(step: OnboardingStepKey, currentlyDone: boolean) {
    if (!currentlyDone && step === "cohortAllocation") {
      const target = selectedCohortId || programCohorts[0]?.id;
      if (!target) return toast.error("No cohorts available for this programme");
      const r = setOnboardingStep(learner!.id, step, true, { cohortId: target });
      if (!r.ok) return toast.error(r.error);
      toast.success("Cohort allocated and onboarding updated");
      return;
    }
    const r = setOnboardingStep(learner!.id, step, !currentlyDone);
    if (!r.ok) return toast.error(r.error);
    toast.success(currentlyDone ? "Onboarding step reverted" : "Onboarding step completed");
  }

  function handleAttendanceChange(sessionId: string, val: string) {
    const status = val === "clear" ? null : (val as AttendanceStatus);
    const r = markAttendance(sessionId, [{ learnerId: learner!.id, status }]);
    if (!r.ok) return toast.error(r.error);
    toast.success("Attendance updated — metrics recalculated");
  }

  function handleSaveGrade(e: React.FormEvent) {
    e.preventDefault();
    if (!gradeTarget) return;
    const score = gradeTarget.status === "Graded" ? Number(gradeTarget.score) : null;
    const r = saveSubmission(learner!.id, gradeTarget.assignmentId, {
      status: gradeTarget.status,
      score,
      feedback: gradeTarget.feedback,
    });
    if (!r.ok) return toast.error(r.error);
    toast.success("Assessment record updated — metrics recalculated");
    setGradeTarget(null);
  }

  return (
    <div className="space-y-4">
      {/* Breadcrumb */}
      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
        <div className="flex items-center gap-1.5">
          <Link to="/learners" className="inline-flex items-center gap-1 hover:text-blue-600 font-medium">
            <ArrowLeft className="h-3.5 w-3.5" /> Learners
          </Link>
          <span>/</span>
          <span className="font-mono text-slate-700">{learner.id}</span>
        </div>
        <span className="text-[11px]">Updated {fmtRelative(learner.updatedAt)}</span>
      </div>

      {/* Header profile banner */}
      <Card className="p-5">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-navy-800 text-base font-semibold text-white">
              {initials(fullName(learner))}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-semibold text-slate-900">{fullName(learner)}</h1>
                <span className="font-mono text-xs text-slate-500">{learner.id}</span>
                <LearnerStatusBadge status={learner.status} />
                <StageBadge stage={stats.stage} />
                <RiskBadge risk={stats.risk} />
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <Mail className="h-3.5 w-3.5 text-slate-400" /> {learner.email}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Phone className="h-3.5 w-3.5 text-slate-400" /> {learner.phone}
                </span>
                {learner.city && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-slate-400" /> {learner.city}
                  </span>
                )}
              </div>
              <div className="mt-1.5 text-xs text-slate-500">
                <span className="font-medium text-slate-700">{university?.name}</span> · {program?.name} ({program?.code}) ·{" "}
                {cohort ? <span className="font-medium text-slate-700">{cohort.name}</span> : <span className="italic">No cohort allocated</span>}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setMsgCat(stats.riskReasons[0] ? RULE_TEMPLATE[stats.riskReasons[0].rule] : undefined);
                setMsgOpen(true);
              }}
            >
              <Mail className="h-3.5 w-3.5" /> Message
            </Button>
            <Button variant="outline" size="sm" onClick={() => setTicketOpen(true)}>
              <LifeBuoy className="h-3.5 w-3.5" /> New ticket
            </Button>
            <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
              <Edit className="h-3.5 w-3.5" /> Edit
            </Button>
            <Button variant="ghost" size="icon" className="text-red-600 hover:bg-red-50 hover:text-red-700" onClick={() => setDeleteOpen(true)} title="Delete learner">
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Metric summary strip */}
        <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div>
            <div className="text-[11px] text-slate-500">Attendance</div>
            <div className="text-base font-semibold text-slate-900 tabular-nums mt-0.5">
              {pct(stats.attendancePct)}{" "}
              <span className="text-xs font-normal text-slate-400">
                ({stats.sessionsAttended}/{stats.sessionsRecorded})
              </span>
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Assignment completion</div>
            <div className="text-base font-semibold text-slate-900 tabular-nums mt-0.5">
              {pct(stats.assignmentCompletionPct)}{" "}
              <span className="text-xs font-normal text-slate-400">
                ({stats.assignmentsCompleted}/{stats.assignmentsDue})
              </span>
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Avg assessment score</div>
            <div className="text-base font-semibold text-slate-900 tabular-nums mt-0.5">{pct(stats.averageScore, 1)}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Onboarding</div>
            <div className="text-base font-semibold text-slate-900 tabular-nums mt-0.5">
              {stats.onboardingCompleted}/7 <span className="text-xs font-normal text-slate-400">({stats.onboardingPct}%)</span>
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Certification</div>
            <div className="mt-1">
              <CertBadge status={stats.certificationStatus} />
            </div>
          </div>
        </div>
      </Card>

      {/* Profile Tabs */}
      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="onboarding">
            Onboarding ({stats.onboardingCompleted}/7)
          </TabsTrigger>
          <TabsTrigger value="attendance">
            Attendance ({stats.sessionsRecorded})
          </TabsTrigger>
          <TabsTrigger value="academics">
            Assignments ({cohortAssignments.length})
          </TabsTrigger>
          <TabsTrigger value="timeline">
            Timeline ({activities.length})
          </TabsTrigger>
          <TabsTrigger value="tickets">
            Support Tickets ({tickets.length})
          </TabsTrigger>
          <TabsTrigger value="communications">
            Communications ({comms.length})
          </TabsTrigger>
          <TabsTrigger value="certification">Certification</TabsTrigger>
        </TabsList>

        {/* 1. OVERVIEW */}
        <TabsContent value="overview">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 space-y-4">
              {/* Risk classification card */}
              <Card>
                <CardHeader className="flex-row items-center justify-between space-y-0">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <ShieldAlert className="h-4 w-4 text-slate-500" /> Rule-based risk assessment
                    </CardTitle>
                    <CardDescription>Transparent evaluation against workspace risk thresholds</CardDescription>
                  </div>
                  <RiskBadge risk={stats.risk} />
                </CardHeader>
                <CardContent className="space-y-3">
                  {stats.riskReasons.length === 0 ? (
                    <div className="rounded-md border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-800">
                      {stats.risk === "Not assessed"
                        ? "Not assessed — learner must be actively enrolled and allocated to a cohort."
                        : "All attendance, engagement, and assignment thresholds are currently healthy."}
                    </div>
                  ) : (
                    <ul className="space-y-1.5">
                      {stats.riskReasons.map((r) => (
                        <li
                          key={r.rule}
                          className={`flex items-start justify-between gap-2 rounded-md border px-3 py-2 text-xs ${
                            r.level === "High" ? "border-red-200 bg-red-50/70 text-red-900" : "border-amber-200 bg-amber-50/70 text-amber-900"
                          }`}
                        >
                          <div>
                            <span className="font-semibold">{RISK_RULE_LABELS[r.rule] ?? r.rule}:</span> {r.detail}
                          </div>
                          <Badge variant={r.level === "High" ? "danger" : "warning"}>{r.level}</Badge>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs">
                    <div className="font-semibold text-slate-700">Recommended next action</div>
                    <p className="mt-0.5 text-slate-600">{stats.recommendedAction}</p>
                  </div>
                </CardContent>
              </Card>

              {/* Personal & Academic details */}
              <Card>
                <CardHeader>
                  <CardTitle>Personal &amp; enrolment details</CardTitle>
                </CardHeader>
                <CardContent>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-xs">
                    <div>
                      <dt className="text-slate-500">University</dt>
                      <dd className="font-medium text-slate-900 mt-0.5">{university?.name}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Programme</dt>
                      <dd className="font-medium text-slate-900 mt-0.5">
                        {program?.name} ({program?.durationWeeks} weeks)
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Cohort</dt>
                      <dd className="font-medium text-slate-900 mt-0.5">
                        {cohort ? `${cohort.name} (${fmtDate(cohort.startDate)} – ${fmtDate(cohort.endDate)})` : "Not allocated"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Registration / Enrolment date</dt>
                      <dd className="font-medium text-slate-900 mt-0.5">
                        {fmtDate(learner.registrationDate)} / {fmtDate(learner.enrolmentDate)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Date of birth</dt>
                      <dd className="font-medium text-slate-900 mt-0.5">{fmtDate(learner.dateOfBirth)}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Last learner activity</dt>
                      <dd className="font-medium text-slate-900 mt-0.5">
                        {stats.lastActivity ? `${fmtDateTime(stats.lastActivity)} (${stats.daysInactive}d ago)` : "No activity recorded"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Engagement status &amp; score</dt>
                      <dd className="mt-0.5 flex items-center gap-2">
                        <EngagementBadge status={stats.engagementStatus} />
                        <span className="text-slate-600 tabular-nums">Score {stats.engagementScore}/100</span>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Open tickets</dt>
                      <dd className="font-medium text-slate-900 mt-0.5">
                        {stats.openTickets} open {stats.overdueTickets > 0 && <span className="text-red-600">({stats.overdueTickets} overdue)</span>}
                      </dd>
                    </div>
                  </dl>
                  {learner.notes && (
                    <div className="mt-4 pt-3 border-t border-slate-100 text-xs">
                      <div className="text-slate-500 mb-1">Internal notes</div>
                      <p className="text-slate-700 whitespace-pre-wrap">{learner.notes}</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Right sidebar controls */}
            <div className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>Ownership &amp; status</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="space-y-1">
                    <Label>Follow-up owner</Label>
                    <Select
                      value={learner.ownerId ?? "none"}
                      onValueChange={(v) => {
                        if (v === "none") return;
                        assignOwner([learner.id], v);
                        toast.success("Follow-up owner updated");
                      }}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue placeholder="Unassigned" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none" disabled>
                          {owner ? owner.name : "Unassigned"}
                        </SelectItem>
                        {staff.map((f) => (
                          <SelectItem key={f.id} value={f.id}>
                            {f.name} ({f.role})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label>Record status</Label>
                    <Select
                      value={learner.status}
                      onValueChange={(v) => {
                        setLearnerStatus([learner.id], v as typeof learner.status);
                        toast.success(`Status updated to ${v}`);
                      }}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Active">Active</SelectItem>
                        <SelectItem value="Deferred">Deferred</SelectItem>
                        <SelectItem value="Withdrawn">Withdrawn</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {learner.onboarding.enrolmentConfirmation && (
                    <div className="space-y-1">
                      <Label>Cohort allocation</Label>
                      <Select
                        value={learner.cohortId ?? "none"}
                        onValueChange={(cid) => {
                          if (cid === "none") return;
                          const r = allocateCohort(learner.id, cid);
                          if (!r.ok) return toast.error(r.error);
                          toast.success("Cohort updated");
                        }}
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue placeholder="Allocate cohort…" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none" disabled>
                            Select cohort…
                          </SelectItem>
                          {programCohorts.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Add staff note</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  <Textarea
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    rows={3}
                    placeholder="Record call outcome, counselling note, or intervention detail…"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => {
                        logActivity(learner.id, "lms_login", "Logged LMS engagement activity", true);
                        toast.success("Recorded learner LMS activity — engagement & risk updated");
                      }}
                    >
                      <Activity className="h-3.5 w-3.5" /> Log LMS activity
                    </Button>
                    <Button
                      size="xs"
                      onClick={() => {
                        const r = addNote(learner.id, noteText);
                        if (!r.ok) return toast.error(r.error);
                        setNoteText("");
                        toast.success("Note added to timeline");
                      }}
                    >
                      Save note
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>

        {/* 2. ONBOARDING */}
        <TabsContent value="onboarding">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <ClipboardCheck className="h-4 w-4 text-blue-600" /> 7-Step Enrolment &amp; Onboarding Workflow
                  </CardTitle>
                  <CardDescription>Complete steps sequentially. Completing Welcome communication logs a simulated welcome email.</CardDescription>
                </div>
                <span className="text-sm font-semibold text-slate-800 tabular-nums">{stats.onboardingPct}% complete</span>
              </div>
              <Progress value={stats.onboardingPct} className="mt-2 h-2" indicatorClassName={stats.onboardingComplete ? "bg-emerald-500" : "bg-blue-600"} />
            </CardHeader>
            <CardContent className="divide-y divide-slate-100">
              {ONBOARDING_STEPS.map((step, index) => {
                const doneAt = learner.onboarding[step.key];
                const prevDone = index === 0 || !!learner.onboarding[ONBOARDING_STEPS[index - 1]!.key];
                const isNext = !doneAt && prevDone;
                return (
                  <div key={step.key} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3">
                    <div className="flex items-start gap-3">
                      {doneAt ? (
                        <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <Circle className={`h-5 w-5 shrink-0 mt-0.5 ${isNext ? "text-blue-500" : "text-slate-300"}`} />
                      )}
                      <div>
                        <div className="text-sm font-medium text-slate-900">
                          {index + 1}. {step.label}
                        </div>
                        <div className="text-xs text-slate-500">
                          {doneAt ? `Completed ${fmtDateTime(doneAt)}` : isNext ? "Ready to complete" : "Waiting on previous step"}
                          {step.key === "cohortAllocation" && cohort ? ` · ${cohort.name}` : ""}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 pl-8 sm:pl-0">
                      {step.key === "cohortAllocation" && !doneAt && isNext && (
                        <Select value={selectedCohortId || programCohorts[0]?.id || ""} onValueChange={setSelectedCohortId}>
                          <SelectTrigger className="h-8 w-44 text-xs">
                            <SelectValue placeholder="Choose cohort" />
                          </SelectTrigger>
                          <SelectContent>
                            {programCohorts.map((c) => (
                              <SelectItem key={c.id} value={c.id}>
                                {c.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                      {step.key !== "registration" && (
                        <Button
                          variant={doneAt ? "outline" : "default"}
                          size="xs"
                          disabled={!doneAt && !isNext}
                          onClick={() => handleStepToggle(step.key, !!doneAt)}
                        >
                          {doneAt ? "Revert" : "Mark complete"}
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 3. ATTENDANCE */}
        <TabsContent value="attendance">
          <Card className="overflow-hidden">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CalendarCheck className="h-4 w-4 text-blue-600" /> Session Attendance History
              </CardTitle>
              <CardDescription>
                {stats.sessionsAttended} of {stats.sessionsRecorded} countable sessions attended ({pct(stats.attendancePct)}). Inline changes immediately update risk and certification eligibility.
              </CardDescription>
            </CardHeader>
            {cohortSessions.length === 0 ? (
              <EmptyState title="No sessions available" description="Allocate this learner to a cohort to track session-wise attendance." />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>#</TableHead>
                    <TableHead>Session</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Faculty</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="w-40">Update</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {cohortSessions.map((s) => {
                    const rec = attendanceMap.get(s.id);
                    const fac = idx.facultyById.get(s.facultyId);
                    return (
                      <TableRow key={s.id}>
                        <TableCell className="tabular-nums text-xs text-slate-500">{s.number}</TableCell>
                        <TableCell className="font-medium text-slate-800">{s.title}</TableCell>
                        <TableCell className="text-xs text-slate-600 whitespace-nowrap">{fmtDate(s.date)}</TableCell>
                        <TableCell className="text-xs text-slate-600">{fac?.name ?? "—"}</TableCell>
                        <TableCell>{rec ? <AttendanceBadge status={rec.status} /> : <span className="text-xs text-slate-400">Not marked</span>}</TableCell>
                        <TableCell>
                          <Select value={rec?.status ?? "clear"} onValueChange={(v) => handleAttendanceChange(s.id, v)}>
                            <SelectTrigger className="h-7 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="clear">Not marked</SelectItem>
                              <SelectItem value="Present">Present</SelectItem>
                              <SelectItem value="Late">Late</SelectItem>
                              <SelectItem value="Absent">Absent</SelectItem>
                              <SelectItem value="Excused">Excused</SelectItem>
                            </SelectContent>
                          </Select>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </Card>
        </TabsContent>

        {/* 4. ASSIGNMENTS */}
        <TabsContent value="academics">
          <Card className="overflow-hidden">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-blue-600" /> Assignments &amp; Assessments
              </CardTitle>
              <CardDescription>
                Completion {pct(stats.assignmentCompletionPct)} · Average score {pct(stats.averageScore, 1)} · {stats.missingCount} missing · {stats.overdueCount} overdue
              </CardDescription>
            </CardHeader>
            {cohortAssignments.length === 0 ? (
              <EmptyState title="No cohort assignments" description="Allocate this learner to a cohort to track assignments and assessments." />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Assessment</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Due date</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Score</TableHead>
                    <TableHead>Feedback</TableHead>
                    <TableHead className="w-28" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {cohortAssignments.map((a) => {
                    const rec = submissionMap.get(a.id);
                    const eff = rec ? effectiveSubmissionStatus(rec, a, idx.now) : new Date(a.dueDate) < idx.now ? "Missing" : "Pending";
                    return (
                      <TableRow key={a.id}>
                        <TableCell className="font-medium text-slate-800">{a.title}</TableCell>
                        <TableCell>
                          <Badge variant="outline">{a.type}</Badge>
                        </TableCell>
                        <TableCell className="text-xs text-slate-600 whitespace-nowrap">{fmtDate(a.dueDate)}</TableCell>
                        <TableCell>
                          <SubmissionBadge status={eff} />
                        </TableCell>
                        <TableCell className="tabular-nums font-medium text-slate-800">
                          {rec?.score !== null && rec?.score !== undefined ? `${rec.score}%` : "—"}
                        </TableCell>
                        <TableCell className="text-xs text-slate-500 max-w-xs truncate">{rec?.feedback || "—"}</TableCell>
                        <TableCell>
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() =>
                              setGradeTarget({
                                assignmentId: a.id,
                                title: a.title,
                                status: rec?.status ?? "Graded",
                                score: rec?.score !== null && rec?.score !== undefined ? String(rec.score) : "78",
                                feedback: rec?.feedback ?? "",
                              })
                            }
                          >
                            Update / Grade
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </Card>
        </TabsContent>

        {/* 5. ENGAGEMENT TIMELINE */}
        <TabsContent value="timeline">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Engagement &amp; Activity Timeline</CardTitle>
                <CardDescription>Complete chronological audit trail of learner LMS interactions and staff actions</CardDescription>
              </div>
              <Button
                variant="outline"
                size="xs"
                onClick={() => {
                  logActivity(learner.id, "lms_session", "Completed live module review in LMS", true);
                  toast.success("Learner LMS engagement logged");
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Log LMS activity
              </Button>
            </CardHeader>
            <CardContent>
              {activities.length === 0 ? (
                <EmptyState title="No activities yet" />
              ) : (
                <ol className="relative border-l border-slate-200 ml-2 space-y-4">
                  {activities.slice(0, 60).map((a) => (
                    <li key={a.id} className="ml-5">
                      <span
                        className={`absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border-2 border-white ${
                          a.engagement ? "bg-blue-600" : "bg-slate-400"
                        }`}
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-slate-800">{a.description}</span>
                        <Badge variant={a.engagement ? "default" : "secondary"}>{a.type.replace("_", " ")}</Badge>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {a.actor} · {fmtDateTime(a.date)} ({fmtRelative(a.date)})
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 6. SUPPORT TICKETS */}
        <TabsContent value="tickets">
          <Card className="overflow-hidden">
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Support Ticket History</CardTitle>
                <CardDescription>{stats.openTickets} open · {tickets.length} total tickets</CardDescription>
              </div>
              <Button size="xs" onClick={() => setTicketOpen(true)}>
                <Plus className="h-3.5 w-3.5" /> Create ticket
              </Button>
            </CardHeader>
            {tickets.length === 0 ? (
              <EmptyState title="No support tickets" description="This learner has not raised any support tickets." />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Ticket ID</TableHead>
                    <TableHead>Category &amp; Subject</TableHead>
                    <TableHead>Priority</TableHead>
                    <TableHead>Owner</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Deadline</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {tickets.map((t) => {
                    const overdue = isTicketOverdue(t, idx.now);
                    return (
                      <TableRow key={t.id} className="cursor-pointer" onClick={() => navigate(`/tickets?open=${t.id}`)}>
                        <TableCell className="font-mono text-xs font-semibold text-blue-600">{t.id}</TableCell>
                        <TableCell>
                          <div className="font-medium text-slate-800">{t.subject}</div>
                          <div className="text-xs text-slate-500">{t.category}</div>
                        </TableCell>
                        <TableCell>
                          <PriorityBadge priority={t.priority} />
                        </TableCell>
                        <TableCell className="text-xs">{t.ownerId ? idx.facultyById.get(t.ownerId)?.name : "Unassigned"}</TableCell>
                        <TableCell>
                          <TicketStatusBadge status={t.status} />
                        </TableCell>
                        <TableCell className={`text-xs whitespace-nowrap ${overdue ? "text-red-600 font-medium" : "text-slate-600"}`}>
                          {fmtDate(t.dueAt)} {overdue && "(Overdue)"}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </Card>
        </TabsContent>

        {/* 7. COMMUNICATIONS */}
        <TabsContent value="communications">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Communication Log</CardTitle>
                <CardDescription>Simulated demo messages are clearly separated from recorded staff interactions.</CardDescription>
              </div>
              <Button size="xs" onClick={() => setMsgOpen(true)}>
                <Plus className="h-3.5 w-3.5" /> Prepare / record
              </Button>
            </CardHeader>
            <CardContent>
              {comms.length === 0 ? (
                <EmptyState title="No communications logged" />
              ) : (
                <div className="divide-y divide-slate-100">
                  {comms.map((c) => (
                    <div key={c.id} className="py-3 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-slate-900">{c.subject}</span>
                          <Badge variant="outline">{c.channel}</Badge>
                          <DeliveryBadge mode={c.mode} />
                        </div>
                        <span className="text-xs text-slate-500">{fmtDateTime(c.sentAt)}</span>
                      </div>
                      <p className="text-xs text-slate-600 whitespace-pre-wrap">{c.body}</p>
                      <div className="text-[11px] text-slate-400">
                        By {c.sentBy} · {c.direction}
                        {c.outcome ? ` · Outcome: ${c.outcome}` : ""}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 8. CERTIFICATION */}
        <TabsContent value="certification">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Award className="h-4 w-4 text-blue-600" /> Certification Eligibility &amp; Issuance
                </CardTitle>
                <CardDescription>Automatically evaluated from attendance, assignments, assessments, onboarding, and blocking tickets.</CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <CertBadge status={stats.certificationStatus} />
                {stats.certificationStatus === "Eligible" && (
                  <Button
                    size="xs"
                    onClick={() => {
                      const r = approveCertification([learner.id]);
                      if (!r.ok) return toast.error(r.error);
                      toast.success("Certification approved");
                    }}
                  >
                    Approve certification
                  </Button>
                )}
                {stats.certificationStatus === "Approved" && (
                  <Button
                    size="xs"
                    onClick={() => {
                      const r = issueCertificates([learner.id]);
                      if (!r.ok) return toast.error(r.error);
                      toast.success("Certificate issued");
                    }}
                  >
                    Issue certificate
                  </Button>
                )}
                {stats.certificationStatus === "Issued" && (
                  <Button variant="outline" size="xs" onClick={() => setCertModalOpen(true)}>
                    View certificate ({learner.certification.certificateNo})
                  </Button>
                )}
                {(stats.certificationStatus === "Approved" || stats.certificationStatus === "Issued") && (
                  <Button
                    variant="ghost"
                    size="xs"
                    className="text-red-600"
                    onClick={() => {
                      revokeCertification(learner.id, "Manual review requested");
                      toast.success("Certification status reset");
                    }}
                  >
                    Revoke
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {stats.certificationConditions.map((c) => (
                <div
                  key={c.key}
                  className={`flex items-center justify-between gap-3 rounded-md border px-3.5 py-2.5 text-xs ${
                    c.met ? "border-emerald-200 bg-emerald-50/50" : "border-slate-200 bg-slate-50/70"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    {c.met ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <Circle className="h-4 w-4 text-slate-400" />}
                    <div>
                      <div className="font-medium text-slate-900">{c.label}</div>
                      <div className="text-slate-500">{c.detail}</div>
                    </div>
                  </div>
                  <Badge variant={c.met ? "success" : "secondary"}>{c.met ? "Met" : "Outstanding"}</Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Modals */}
      <LearnerFormModal open={editOpen} onOpenChange={setEditOpen} learner={learner} />
      <ComposeMessageModal open={msgOpen} onOpenChange={setMsgOpen} learnerIds={[learner.id]} defaultCategory={msgCat} />
      <TicketFormModal open={ticketOpen} onOpenChange={setTicketOpen} defaultLearnerId={learner.id} />

      <Dialog open={!!gradeTarget} onOpenChange={(o) => !o && setGradeTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{gradeTarget?.title}</DialogTitle>
            <DialogDescription>Update submission status and assessment score for {fullName(learner)}.</DialogDescription>
          </DialogHeader>
          {gradeTarget && (
            <form onSubmit={handleSaveGrade} className="space-y-3">
              <div className="space-y-1">
                <Label>Status</Label>
                <Select
                  value={gradeTarget.status}
                  onValueChange={(v) => setGradeTarget({ ...gradeTarget, status: v as typeof gradeTarget.status })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Pending">Pending</SelectItem>
                    <SelectItem value="Submitted">Submitted</SelectItem>
                    <SelectItem value="Graded">Graded</SelectItem>
                    <SelectItem value="Missing">Missing</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {gradeTarget.status === "Graded" && (
                <div className="space-y-1">
                  <Label>Score (0–100%)</Label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={gradeTarget.score}
                    onChange={(e) => setGradeTarget({ ...gradeTarget, score: e.target.value })}
                  />
                </div>
              )}
              <div className="space-y-1">
                <Label>Faculty feedback</Label>
                <Textarea
                  value={gradeTarget.feedback}
                  onChange={(e) => setGradeTarget({ ...gradeTarget, feedback: e.target.value })}
                  rows={3}
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setGradeTarget(null)}>
                  Cancel
                </Button>
                <Button type="submit">Save record</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={certModalOpen} onOpenChange={setCertModalOpen}>
        <DialogContent className="max-w-xl">
          <div className="rounded-lg border-4 border-double border-navy-800 p-8 text-center space-y-4 bg-white">
            <div className="text-xs uppercase tracking-[0.2em] text-slate-500">{university?.name}</div>
            <div className="text-2xl font-bold text-navy-900 tracking-tight">Certificate of Completion</div>
            <p className="text-xs text-slate-500">This certifies that</p>
            <div className="text-xl font-semibold text-blue-700">{fullName(learner)}</div>
            <p className="text-xs text-slate-600 max-w-md mx-auto">
              has successfully completed all academic, attendance, and assessment requirements for{" "}
              <strong className="text-slate-900">{program?.name}</strong> ({cohort?.name}).
            </p>
            <div className="pt-4 flex items-center justify-between text-[11px] text-slate-500 border-t border-slate-200">
              <span>Certificate No: {learner.certification.certificateNo}</span>
              <span>Issued: {fmtDate(learner.certification.issuedAt)}</span>
            </div>
          </div>
          <DialogFooter className="no-print">
            <Button variant="outline" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" /> Print
            </Button>
            <Button onClick={() => setCertModalOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Delete ${fullName(learner)} (${learner.id})?`}
        description="This permanently removes the learner and all associated records."
        confirmLabel="Delete learner"
        destructive
        onConfirm={() => {
          deleteLearners([learner.id]);
          toast.success(`Deleted ${fullName(learner)}`);
          navigate("/learners");
        }}
      />
    </div>
  );
}
