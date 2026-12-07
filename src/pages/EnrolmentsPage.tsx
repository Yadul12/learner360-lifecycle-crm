import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { CheckCircle2, GraduationCap, Layers, Plus, Search, UserCheck } from "lucide-react";
import { useData } from "@/store/derived";
import { advanceOnboarding, allocateCohort } from "@/store/actions";
import { fmtDate, fullName, num, pct, ratio } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/controls";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, KpiCard, PageHeader, Pagination } from "@/components/shared/common";
import { EMPTY_SCOPE, ScopeFilters, matchesScope, type ScopeFilter } from "@/components/shared/scope-filters";
import { LearnerStatusBadge, StageBadge } from "@/components/shared/status-badges";
import { LearnerFormModal } from "@/components/modals/LearnerFormModal";

const PAGE_SIZE = 20;

export function EnrolmentsPage() {
  const { db, idx } = useData();
  const [scope, setScope] = useState<ScopeFilter>(EMPTY_SCOPE);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"pending" | "enrolled" | "cohorts">("pending");
  const [page, setPage] = useState(1);
  const [addOpen, setAddOpen] = useState(false);

  // Cohort allocation modal
  const [allocLearnerId, setAllocLearnerId] = useState<string | null>(null);
  const [targetCohortId, setTargetCohortId] = useState<string>("");

  const scoped = useMemo(() => db.learners.filter((l) => matchesScope(l, scope)), [db.learners, scope]);

  const metrics = useMemo(() => {
    let awaitingEnrolment = 0;
    let awaitingCohort = 0;
    let allocated = 0;
    let withdrawn = 0;
    for (const l of scoped) {
      if (l.status === "Withdrawn") withdrawn++;
      else if (!l.onboarding.enrolmentConfirmation) awaitingEnrolment++;
      else if (!l.cohortId) awaitingCohort++;
      else allocated++;
    }
    return { total: scoped.length, awaitingEnrolment, awaitingCohort, allocated, withdrawn };
  }, [scoped]);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scoped.filter((l) => {
      if (tab === "pending" && (l.status === "Withdrawn" || (l.onboarding.enrolmentConfirmation && l.cohortId))) return false;
      if (tab === "enrolled" && !l.onboarding.enrolmentConfirmation) return false;
      if (q && !`${l.id} ${l.firstName} ${l.lastName} ${l.email}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [scoped, tab, search]);

  const pageRows = filteredList.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const cohortCards = useMemo(() => {
    return db.cohorts
      .filter((c) => {
        const p = idx.programById.get(c.programId);
        if (scope.universityId !== "all" && p?.universityId !== scope.universityId) return false;
        if (scope.programId !== "all" && c.programId !== scope.programId) return false;
        if (scope.cohortId !== "all" && c.id !== scope.cohortId) return false;
        return true;
      })
      .map((c) => {
        const prog = idx.programById.get(c.programId);
        const uni = prog ? idx.universityById.get(prog.universityId) : undefined;
        const coord = idx.facultyById.get(c.coordinatorId);
        const members = db.learners.filter((l) => l.cohortId === c.id);
        const active = members.filter((l) => l.status === "Active").length;
        return { cohort: c, prog, uni, coord, total: members.length, active, fillPct: Math.min(100, Math.round(ratio(members.length, c.capacity))) };
      });
  }, [db.cohorts, db.learners, idx, scope]);

  const allocLearner = allocLearnerId ? idx.learnerById.get(allocLearnerId) : null;
  const allocCohorts = allocLearner ? db.cohorts.filter((c) => c.programId === allocLearner.programId) : [];

  function openAlloc(learnerId: string) {
    const l = idx.learnerById.get(learnerId);
    if (!l) return;
    const cList = db.cohorts.filter((c) => c.programId === l.programId);
    setAllocLearnerId(learnerId);
    setTargetCohortId(l.cohortId ?? cList[0]?.id ?? "");
  }

  function handleConfirmAlloc() {
    if (!allocLearner || !targetCohortId) return;
    if (!allocLearner.onboarding.enrolmentConfirmation) {
      const r = advanceOnboarding([allocLearner.id], "cohortAllocation", targetCohortId);
      if (r.errors.length) return toast.error(r.errors[0]);
      toast.success(`Enrolment confirmed and allocated ${fullName(allocLearner)} to cohort`);
    } else {
      const r = allocateCohort(allocLearner.id, targetCohortId);
      if (!r.ok) return toast.error(r.error);
      toast.success(`Cohort updated for ${fullName(allocLearner)}`);
    }
    setAllocLearnerId(null);
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Enrolments & Cohort Allocation"
        description="Confirm pending enrolments, allocate learners to active cohorts, and monitor cohort capacity."
        actions={
          <>
            <ScopeFilters db={db} value={scope} onChange={setScope} compact />
            <Button size="sm" onClick={() => setAddOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> Register learner
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <KpiCard label="Awaiting enrolment" value={num(metrics.awaitingEnrolment)} sub="Pending docs / verification" icon={<GraduationCap className="h-4 w-4" />} tone="amber" />
        <KpiCard label="Awaiting cohort" value={num(metrics.awaitingCohort)} sub="Enrolled, needs cohort slot" icon={<Layers className="h-4 w-4" />} tone="blue" />
        <KpiCard label="Enrolled & allocated" value={num(metrics.allocated)} sub={`${pct(ratio(metrics.allocated, metrics.total), 1)} of scoped`} icon={<CheckCircle2 className="h-4 w-4" />} tone="green" />
        <KpiCard label="Active cohorts" value={num(cohortCards.length)} sub={`${num(metrics.withdrawn)} withdrawn`} icon={<UserCheck className="h-4 w-4" />} tone="default" />
      </div>

      <Tabs
        value={tab}
        onValueChange={(v) => {
          setTab(v as typeof tab);
          setPage(1);
        }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <TabsList className="w-auto">
            <TabsTrigger value="pending">Pending queue ({metrics.awaitingEnrolment + metrics.awaitingCohort})</TabsTrigger>
            <TabsTrigger value="enrolled">All enrolled ({metrics.allocated + metrics.awaitingCohort})</TabsTrigger>
            <TabsTrigger value="cohorts">Cohort capacity ({cohortCards.length})</TabsTrigger>
          </TabsList>
          {tab !== "cohorts" && (
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search learner…" className="h-8 pl-8 text-xs" />
            </div>
          )}
        </div>

        <TabsContent value="pending">
          <Card className="overflow-hidden">
            {pageRows.length === 0 ? (
              <EmptyState title="No pending enrolments" description="Every active learner in this scope is enrolled and allocated to a cohort." />
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Learner</TableHead>
                      <TableHead>University &amp; Programme</TableHead>
                      <TableHead>Registered</TableHead>
                      <TableHead>Stage</TableHead>
                      <TableHead>Checklist progress</TableHead>
                      <TableHead className="w-48">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pageRows.map((l) => {
                      const s = idx.stats.get(l.id)!;
                      const prog = idx.programById.get(l.programId);
                      const uni = idx.universityById.get(l.universityId);
                      return (
                        <TableRow key={l.id}>
                          <TableCell>
                            <Link to={`/learners/${l.id}`} className="font-medium text-slate-900 hover:text-blue-600">
                              {fullName(l)}
                            </Link>
                            <div className="text-xs text-slate-500">
                              {l.id} · {l.email}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs">
                            <div className="font-medium text-slate-800">{prog?.name}</div>
                            <div className="text-slate-500">{uni?.name}</div>
                          </TableCell>
                          <TableCell className="text-xs text-slate-600 whitespace-nowrap">{fmtDate(l.registrationDate)}</TableCell>
                          <TableCell>
                            <StageBadge stage={s.stage} />
                          </TableCell>
                          <TableCell className="min-w-[130px]">
                            <div className="text-[11px] text-slate-600 mb-1">{s.onboardingCompleted}/7 steps</div>
                            <Progress value={s.onboardingPct} />
                          </TableCell>
                          <TableCell>
                            <Button size="xs" onClick={() => openAlloc(l.id)}>
                              {l.onboarding.enrolmentConfirmation ? "Allocate cohort" : "Confirm & allocate"}
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
                <Pagination page={page} pageSize={PAGE_SIZE} total={filteredList.length} onPageChange={setPage} />
              </>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="enrolled">
          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Learner</TableHead>
                  <TableHead>Programme</TableHead>
                  <TableHead>Cohort</TableHead>
                  <TableHead>Enrolled date</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-36">Cohort transfer</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageRows.map((l) => {
                  const prog = idx.programById.get(l.programId);
                  const cohort = l.cohortId ? idx.cohortById.get(l.cohortId) : null;
                  return (
                    <TableRow key={l.id}>
                      <TableCell>
                        <Link to={`/learners/${l.id}`} className="font-medium text-slate-900 hover:text-blue-600">
                          {fullName(l)}
                        </Link>
                        <div className="text-xs text-slate-500">{l.id}</div>
                      </TableCell>
                      <TableCell className="text-xs text-slate-700">{prog?.name}</TableCell>
                      <TableCell className="text-xs font-medium text-slate-800">{cohort?.name ?? "Unallocated"}</TableCell>
                      <TableCell className="text-xs text-slate-600 whitespace-nowrap">{fmtDate(l.enrolmentDate)}</TableCell>
                      <TableCell>
                        <LearnerStatusBadge status={l.status} />
                      </TableCell>
                      <TableCell>
                        <Button variant="outline" size="xs" onClick={() => openAlloc(l.id)}>
                          {cohort ? "Transfer cohort" : "Allocate"}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <Pagination page={page} pageSize={PAGE_SIZE} total={filteredList.length} onPageChange={setPage} />
          </Card>
        </TabsContent>

        <TabsContent value="cohorts">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {cohortCards.map(({ cohort, prog, uni, coord, total, active, fillPct }) => (
              <Card key={cohort.id}>
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle>{cohort.name}</CardTitle>
                      <CardDescription>
                        {prog?.name} · {uni?.shortName}
                      </CardDescription>
                    </div>
                    <Badge variant={fillPct >= 90 ? "warning" : "default"}>{total}/{cohort.capacity}</Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2.5 text-xs">
                  <Progress value={fillPct} indicatorClassName={fillPct >= 90 ? "bg-amber-500" : "bg-blue-600"} />
                  <div className="flex justify-between text-slate-500">
                    <span>Duration</span>
                    <span className="text-slate-700 font-medium">
                      {fmtDate(cohort.startDate)} – {fmtDate(cohort.endDate)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-500">
                    <span>Active learners</span>
                    <span className="text-slate-700 font-medium">{active} active</span>
                  </div>
                  <div className="flex justify-between text-slate-500">
                    <span>Coordinator</span>
                    <span className="text-slate-700">{coord?.name ?? "—"}</span>
                  </div>
                  <div className="pt-1 flex justify-end">
                    <Button variant="outline" size="xs" asChild>
                      <Link to={`/learners?cohort=${cohort.id}`}>View learners →</Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={!!allocLearnerId} onOpenChange={(o) => !o && setAllocLearnerId(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{allocLearner?.cohortId ? "Transfer learner cohort" : "Confirm enrolment & allocate cohort"}</DialogTitle>
            <DialogDescription>
              {allocLearner && `${fullName(allocLearner)} (${allocLearner.id}) · ${idx.programById.get(allocLearner.programId)?.name}`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Select value={targetCohortId} onValueChange={setTargetCohortId}>
              <SelectTrigger>
                <SelectValue placeholder="Choose cohort" />
              </SelectTrigger>
              <SelectContent>
                {allocCohorts.map((c) => {
                  const count = db.learners.filter((l) => l.cohortId === c.id).length;
                  return (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name} ({count}/{c.capacity} seats)
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAllocLearnerId(null)}>
              Cancel
            </Button>
            <Button onClick={handleConfirmAlloc}>Confirm allocation</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <LearnerFormModal open={addOpen} onOpenChange={setAddOpen} />
    </div>
  );
}
