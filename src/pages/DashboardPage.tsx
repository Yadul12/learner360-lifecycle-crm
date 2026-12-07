import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardCheck,
  GraduationCap,
  LifeBuoy,
  UserMinus,
  Users,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { format, startOfWeek, subWeeks } from "date-fns";
import { useData } from "@/store/derived";
import { isTicketOpen, isTicketOverdue } from "@/lib/derive";
import { DAY_MS, average, fmtRelative, fullName, num, pct, ratio } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { KpiCard, PageHeader } from "@/components/shared/common";
import { EMPTY_SCOPE, ScopeFilters, matchesScope, type ScopeFilter } from "@/components/shared/scope-filters";
import { PriorityBadge, RiskBadge, TicketStatusBadge } from "@/components/shared/status-badges";

export function DashboardPage() {
  const { db, idx } = useData();
  const [scope, setScope] = useState<ScopeFilter>(EMPTY_SCOPE);

  const scopedLearners = useMemo(() => db.learners.filter((l) => matchesScope(l, scope)), [db.learners, scope]);
  const learnerIdSet = useMemo(() => new Set(scopedLearners.map((l) => l.id)), [scopedLearners]);

  // ── 8 KPIs calculated from actual records ──
  const kpis = useMemo(() => {
    const total = scopedLearners.length;
    let enrolled = 0;
    let activeEngaged = 0;
    let inactive = 0;
    let highRisk = 0;
    let medRisk = 0;
    let onboardingDone = 0;
    let certEligible = 0;
    let certIssued = 0;

    for (const l of scopedLearners) {
      const s = idx.stats.get(l.id)!;
      if (s.enrolled) enrolled++;
      if (l.status === "Active" && s.engagementStatus === "Active") activeEngaged++;
      if (l.status === "Active" && (s.engagementStatus === "Inactive" || s.engagementStatus === "No activity")) inactive++;
      if (s.risk === "High") highRisk++;
      if (s.risk === "Medium") medRisk++;
      if (s.onboardingComplete) onboardingDone++;
      if (s.certificationStatus === "Eligible" || s.certificationStatus === "Approved") certEligible++;
      if (s.certificationStatus === "Issued") certIssued++;
    }

    const scopedTickets = db.tickets.filter((t) => learnerIdSet.has(t.learnerId));
    const openTickets = scopedTickets.filter(isTicketOpen);
    const overdueTickets = openTickets.filter((t) => isTicketOverdue(t, idx.now));

    const scopedUniCount = new Set(scopedLearners.map((l) => l.universityId)).size;
    const scopedCohortCount = new Set(scopedLearners.map((l) => l.cohortId).filter(Boolean)).size;

    return {
      total,
      scopedUniCount,
      scopedCohortCount,
      enrolled,
      activeEngaged,
      inactive,
      highRisk,
      medRisk,
      atRisk: highRisk + medRisk,
      onboardingDone,
      onboardingPct: ratio(onboardingDone, total),
      openTickets: openTickets.length,
      overdueTickets: overdueTickets.length,
      certEligible: certEligible + certIssued,
      certReadyNow: certEligible,
      certIssued,
    };
  }, [scopedLearners, idx, db.tickets, learnerIdSet]);

  // ── 1. Lifecycle funnel ──
  const funnelData = useMemo(() => {
    let registered = 0;
    let enrolled = 0;
    let onboarded = 0;
    let learning = 0;
    let assessed = 0;
    let certReady = 0;
    let certified = 0;
    for (const l of scopedLearners) {
      const s = idx.stats.get(l.id)!;
      registered++;
      if (s.enrolled) enrolled++;
      if (s.onboardingComplete) onboarded++;
      if (s.sessionsRecorded > 0) learning++;
      if (s.averageScore !== null) assessed++;
      if (s.certificationEligible || l.certification.approvedAt || l.certification.issuedAt) certReady++;
      if (l.certification.issuedAt) certified++;
    }
    const base = Math.max(1, registered);
    return [
      { stage: "Registered", count: registered, pct: Math.round((registered / base) * 100) },
      { stage: "Enrolled", count: enrolled, pct: Math.round((enrolled / base) * 100) },
      { stage: "Onboarded", count: onboarded, pct: Math.round((onboarded / base) * 100) },
      { stage: "Learning", count: learning, pct: Math.round((learning / base) * 100) },
      { stage: "Assessed", count: assessed, pct: Math.round((assessed / base) * 100) },
      { stage: "Cert. Ready", count: certReady, pct: Math.round((certReady / base) * 100) },
      { stage: "Certified", count: certified, pct: Math.round((certified / base) * 100) },
    ];
  }, [scopedLearners, idx.stats]);

  // ── 2. Weekly engagement (8 weeks of actual learner activities + attendance + submissions) ──
  const weeklyEngagement = useMemo(() => {
    const weeks = Array.from({ length: 8 }, (_, i) => {
      const start = startOfWeek(subWeeks(idx.now, 7 - i), { weekStartsOn: 1 });
      return {
        label: format(start, "dd MMM"),
        startMs: start.getTime(),
        endMs: start.getTime() + 7 * DAY_MS,
        events: 0,
        learners: new Set<string>(),
      };
    });
    const record = (iso: string, lid: string) => {
      const ms = new Date(iso).getTime();
      for (const w of weeks) {
        if (ms >= w.startMs && ms < w.endMs) {
          w.events++;
          w.learners.add(lid);
          break;
        }
      }
    };
    for (const a of db.activities) if (a.engagement && learnerIdSet.has(a.learnerId)) record(a.date, a.learnerId);
    for (const a of db.attendance)
      if ((a.status === "Present" || a.status === "Late") && learnerIdSet.has(a.learnerId)) record(a.date, a.learnerId);
    for (const s of db.submissions) if (s.submittedAt && learnerIdSet.has(s.learnerId)) record(s.submittedAt, s.learnerId);
    return weeks.map((w) => ({ week: w.label, activeLearners: w.learners.size, interactions: w.events }));
  }, [db.activities, db.attendance, db.submissions, learnerIdSet, idx.now]);

  // ── 3. Attendance distribution ──
  const attendanceDist = useMemo(() => {
    const buckets = [
      { band: "< 60% (High risk)", count: 0, color: "#dc2626" },
      { band: "60–74% (At risk)", count: 0, color: "#d97706" },
      { band: "75–89% (Healthy)", count: 0, color: "#2563eb" },
      { band: "90–100% (Excellent)", count: 0, color: "#059669" },
    ];
    for (const l of scopedLearners) {
      const att = idx.stats.get(l.id)!.attendancePct;
      if (att === null) continue;
      if (att < 60) buckets[0]!.count++;
      else if (att < 75) buckets[1]!.count++;
      else if (att < 90) buckets[2]!.count++;
      else buckets[3]!.count++;
    }
    return buckets;
  }, [scopedLearners, idx.stats]);

  // ── 4. Learner retention by programme ──
  const retentionData = useMemo(() => {
    const programs = db.programs.filter(
      (p) => (scope.universityId === "all" || p.universityId === scope.universityId) && (scope.programId === "all" || p.id === scope.programId),
    );
    return programs.map((p) => {
      const list = scopedLearners.filter((l) => l.programId === p.id && (l.onboarding.enrolmentConfirmation || l.status === "Withdrawn"));
      const active = list.filter((l) => l.status === "Active").length;
      const deferred = list.filter((l) => l.status === "Deferred").length;
      const withdrawn = list.filter((l) => l.status === "Withdrawn").length;
      const rate = list.length ? Math.round((active / list.length) * 1000) / 10 : 0;
      return { code: p.code, name: p.name, active, deferred, withdrawn, retentionRate: rate };
    });
  }, [db.programs, scopedLearners, scope.universityId, scope.programId]);

  // ── 5. Cohort performance ──
  const cohortPerf = useMemo(() => {
    const cohorts = db.cohorts.filter((c) => {
      const prog = idx.programById.get(c.programId);
      if (scope.universityId !== "all" && prog?.universityId !== scope.universityId) return false;
      if (scope.programId !== "all" && c.programId !== scope.programId) return false;
      if (scope.cohortId !== "all" && c.id !== scope.cohortId) return false;
      return true;
    });
    return cohorts.map((c) => {
      const members = scopedLearners.filter((l) => l.cohortId === c.id);
      const atts = members.map((l) => idx.stats.get(l.id)!.attendancePct).filter((x): x is number => x !== null);
      const comps = members.map((l) => idx.stats.get(l.id)!.assignmentCompletionPct).filter((x): x is number => x !== null);
      const scores = members.map((l) => idx.stats.get(l.id)!.averageScore).filter((x): x is number => x !== null);
      return {
        cohort: c.name.replace(" · ", "\n"),
        short: c.name,
        learners: members.length,
        attendance: Math.round(average(atts) ?? 0),
        completion: Math.round(average(comps) ?? 0),
        score: Math.round(average(scores) ?? 0),
      };
    });
  }, [db.cohorts, idx, scopedLearners, scope]);

  // ── Actionable queues ──
  const priorityRisk = useMemo(
    () =>
      scopedLearners
        .map((l) => ({ learner: l, stats: idx.stats.get(l.id)! }))
        .filter((x) => x.stats.risk === "High")
        .sort((a, b) => b.stats.riskReasons.length - a.stats.riskReasons.length || (a.stats.attendancePct ?? 100) - (b.stats.attendancePct ?? 100))
        .slice(0, 6),
    [scopedLearners, idx.stats],
  );

  const priorityTickets = useMemo(
    () =>
      db.tickets
        .filter((t) => learnerIdSet.has(t.learnerId) && isTicketOpen(t))
        .sort((a, b) => {
          const ao = isTicketOverdue(a, idx.now) ? 1 : 0;
          const bo = isTicketOverdue(b, idx.now) ? 1 : 0;
          if (ao !== bo) return bo - ao;
          return a.dueAt.localeCompare(b.dueAt);
        })
        .slice(0, 6),
    [db.tickets, learnerIdSet, idx.now],
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Learner Intelligence Dashboard"
        description="Live operational metrics calculated directly from learner, attendance, assessment, and ticket records."
        actions={<ScopeFilters db={db} value={scope} onChange={setScope} compact />}
      />

      {/* 8 compact KPI cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <KpiCard
          label="Total registered"
          value={num(kpis.total)}
          sub={`${kpis.scopedUniCount} ${kpis.scopedUniCount === 1 ? "university" : "universities"} · ${kpis.scopedCohortCount} ${kpis.scopedCohortCount === 1 ? "cohort" : "cohorts"}`}
          icon={<Users className="h-4 w-4" />}
          tone="blue"
          href="/learners"
        />
        <KpiCard
          label="Enrolled learners"
          value={num(kpis.enrolled)}
          sub={`${pct(ratio(kpis.enrolled, kpis.total), 1)} of registered`}
          icon={<GraduationCap className="h-4 w-4" />}
          tone="blue"
          href="/enrolments"
        />
        <KpiCard
          label="Active learners"
          value={num(kpis.activeEngaged)}
          sub="Engaged within last 7 days"
          icon={<Activity className="h-4 w-4" />}
          tone="green"
          href="/learners?engagement=Active"
        />
        <KpiCard
          label="Inactive learners"
          value={num(kpis.inactive)}
          sub={`No activity ≥ ${db.settings.risk.inactivityDaysHigh}d or none`}
          icon={<UserMinus className="h-4 w-4" />}
          tone="amber"
          href="/learners?engagement=Inactive"
        />
        <KpiCard
          label="At-risk learners"
          value={num(kpis.atRisk)}
          sub={`${kpis.highRisk} high risk · ${kpis.medRisk} medium risk`}
          icon={<AlertTriangle className="h-4 w-4" />}
          tone="red"
          href="/at-risk"
        />
        <KpiCard
          label="Onboarding completion"
          value={pct(kpis.onboardingPct, 1)}
          sub={`${num(kpis.onboardingDone)} of ${num(kpis.total)} completed 7/7 steps`}
          icon={<ClipboardCheck className="h-4 w-4" />}
          tone="green"
          href="/onboarding"
        />
        <KpiCard
          label="Open support tickets"
          value={num(kpis.openTickets)}
          sub={kpis.overdueTickets > 0 ? `${kpis.overdueTickets} past SLA deadline` : "All within SLA"}
          icon={<LifeBuoy className="h-4 w-4" />}
          tone={kpis.overdueTickets > 0 ? "red" : "default"}
          href="/tickets"
        />
        <KpiCard
          label="Certification eligible"
          value={num(kpis.certEligible)}
          sub={`${kpis.certReadyNow} ready/approved · ${kpis.certIssued} issued`}
          icon={<Award className="h-4 w-4" />}
          tone="green"
          href="/certifications"
        />
      </div>

      {/* Row 1: Lifecycle funnel + Weekly engagement */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Learner lifecycle funnel</CardTitle>
            <CardDescription>Progression from Registration through Certification across current filter scope</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={funnelData} layout="vertical" margin={{ top: 4, right: 24, left: 12, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                  <XAxis type="number" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis dataKey="stage" type="category" width={88} tick={{ fontSize: 11, fill: "#334155" }} />
                  <Tooltip
                    formatter={(v: number, _n, p) => [`${v} learners (${p.payload.pct}%)`, "Count"]}
                    contentStyle={{ borderRadius: 8, borderColor: "#e2e8f0", fontSize: 12 }}
                  />
                  <Bar dataKey="count" fill="#2563eb" radius={[0, 4, 4, 0]} barSize={20} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Weekly learner engagement</CardTitle>
            <CardDescription>Unique active learners and recorded learning interactions over the past 8 weeks</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={weeklyEngagement} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="engGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563eb" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="week" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748b" }} />
                  <Tooltip contentStyle={{ borderRadius: 8, borderColor: "#e2e8f0", fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area
                    type="monotone"
                    dataKey="activeLearners"
                    name="Active learners"
                    stroke="#2563eb"
                    strokeWidth={2}
                    fill="url(#engGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="interactions"
                    name="Total interactions"
                    stroke="#0f766e"
                    strokeWidth={1.75}
                    fillOpacity={0}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Row 2: Attendance distribution + Learner retention */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Attendance distribution</CardTitle>
            <CardDescription>Enrolled learners grouped by cumulative session attendance band</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={attendanceDist} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="band" tick={{ fontSize: 11, fill: "#475569" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748b" }} />
                  <Tooltip contentStyle={{ borderRadius: 8, borderColor: "#e2e8f0", fontSize: 12 }} />
                  <Bar dataKey="count" name="Learners" radius={[4, 4, 0, 0]} barSize={44}>
                    {attendanceDist.map((b) => (
                      <Cell key={b.band} fill={b.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Learner retention by programme</CardTitle>
            <CardDescription>Active vs deferred/withdrawn enrolled learners and retention rate (%)</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={retentionData} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="code" tick={{ fontSize: 11, fill: "#475569" }} />
                  <YAxis yAxisId="left" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis yAxisId="right" orientation="right" domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <Tooltip contentStyle={{ borderRadius: 8, borderColor: "#e2e8f0", fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar yAxisId="left" dataKey="active" name="Active" stackId="a" fill="#2563eb" barSize={26} />
                  <Bar yAxisId="left" dataKey="deferred" name="Deferred" stackId="a" fill="#f59e0b" barSize={26} />
                  <Bar yAxisId="left" dataKey="withdrawn" name="Withdrawn" stackId="a" fill="#ef4444" radius={[4, 4, 0, 0]} barSize={26} />
                  <Line yAxisId="right" type="monotone" dataKey="retentionRate" name="Retention %" stroke="#059669" strokeWidth={2} dot={{ r: 3 }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Row 3: Cohort performance */}
      <Card>
        <CardHeader>
          <CardTitle>Cohort performance comparison</CardTitle>
          <CardDescription>Average attendance, assignment completion, and graded assessment score across cohorts</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cohortPerf} margin={{ top: 8, right: 16, left: 0, bottom: 16 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="short" tick={{ fontSize: 10, fill: "#475569" }} interval={0} angle={-18} textAnchor="end" height={48} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: "#64748b" }} />
                <Tooltip contentStyle={{ borderRadius: 8, borderColor: "#e2e8f0", fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="attendance" name="Avg Attendance %" fill="#2563eb" radius={[3, 3, 0, 0]} />
                <Bar dataKey="completion" name="Assignment Completion %" fill="#0ea5e9" radius={[3, 3, 0, 0]} />
                <Bar dataKey="score" name="Avg Score %" fill="#10b981" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Row 4: Operational queues */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Immediate at-risk interventions</CardTitle>
              <CardDescription>High-risk learners with the most triggered risk rules</CardDescription>
            </div>
            <Button variant="ghost" size="xs" asChild>
              <Link to="/at-risk?level=High">
                View all <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            {priorityRisk.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" /> No high-risk learners in this scope.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {priorityRisk.map(({ learner, stats }) => {
                  const cohort = learner.cohortId ? idx.cohortById.get(learner.cohortId) : null;
                  return (
                    <Link
                      key={learner.id}
                      to={`/learners/${learner.id}`}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-50 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-slate-900 truncate">{fullName(learner)}</span>
                          <span className="text-[11px] text-slate-400">{learner.id}</span>
                        </div>
                        <div className="text-xs text-slate-500 truncate mt-0.5">
                          {cohort?.name ?? "Unallocated"} · {stats.riskReasons[0]?.detail}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-medium text-slate-700 tabular-nums">{pct(stats.attendancePct)}</span>
                        <RiskBadge risk={stats.risk} />
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Priority open support tickets</CardTitle>
              <CardDescription>Sorted by overdue SLA status and resolution deadline</CardDescription>
            </div>
            <Button variant="ghost" size="xs" asChild>
              <Link to="/tickets">
                View all <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            {priorityTickets.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" /> No open support tickets in this scope.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {priorityTickets.map((t) => {
                  const learner = idx.learnerById.get(t.learnerId);
                  const overdue = isTicketOverdue(t, idx.now);
                  return (
                    <Link
                      key={t.id}
                      to={`/tickets?open=${t.id}`}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-50 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-slate-700">{t.id}</span>
                          <span className="text-sm font-medium text-slate-900 truncate">{t.subject}</span>
                        </div>
                        <div className="text-xs text-slate-500 truncate mt-0.5">
                          {learner ? fullName(learner) : t.learnerId} · {t.category} ·{" "}
                          <span className={overdue ? "font-medium text-red-600" : ""}>
                            {overdue ? `Overdue (${fmtRelative(t.dueAt)})` : `Due ${fmtRelative(t.dueAt)}`}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <PriorityBadge priority={t.priority} />
                        <TicketStatusBadge status={t.status} />
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
