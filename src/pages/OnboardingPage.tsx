import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Check, CheckCircle2, ClipboardCheck, FastForward, Search } from "lucide-react";
import { ONBOARDING_STEPS, type OnboardingStepKey } from "@/types";
import { useData } from "@/store/derived";
import { advanceOnboarding, setOnboardingStep } from "@/store/actions";
import { DAY_MS, fullName, pct, ratio } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/controls";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, PageHeader, Pagination } from "@/components/shared/common";
import { EMPTY_SCOPE, ScopeFilters, matchesScope, type ScopeFilter } from "@/components/shared/scope-filters";

const PAGE_SIZE = 20;

export function OnboardingPage() {
  const { db, idx } = useData();
  const [params] = useSearchParams();
  const [scope, setScope] = useState<ScopeFilter>(EMPTY_SCOPE);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState(params.get("filter") === "stalled" ? "stalled" : "incomplete");
  const [page, setPage] = useState(1);

  const scoped = useMemo(() => db.learners.filter((l) => l.status !== "Withdrawn" && matchesScope(l, scope)), [db.learners, scope]);

  const stepCounts = useMemo(
    () =>
      ONBOARDING_STEPS.map((s) => {
        const count = scoped.filter((l) => !!l.onboarding[s.key]).length;
        return { ...s, count, pct: ratio(count, scoped.length) };
      }),
    [scoped],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scoped
      .filter((l) => {
        const s = idx.stats.get(l.id)!;
        if (statusFilter === "incomplete" && s.onboardingComplete) return false;
        if (statusFilter === "complete" && !s.onboardingComplete) return false;
        if (statusFilter === "stalled") {
          const stalled = !s.onboardingComplete && idx.now.getTime() - new Date(l.updatedAt).getTime() > 7 * DAY_MS;
          if (!stalled) return false;
        }
        if (q && !`${l.id} ${l.firstName} ${l.lastName} ${l.email}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => idx.stats.get(a.id)!.onboardingCompleted - idx.stats.get(b.id)!.onboardingCompleted);
  }, [scoped, statusFilter, search, idx]);

  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  function handleToggle(learnerId: string, step: OnboardingStepKey, currentlyDone: boolean) {
    const l = idx.learnerById.get(learnerId);
    if (!l) return;
    if (!currentlyDone && step === "cohortAllocation") {
      const cohort = [...db.cohorts].filter((c) => c.programId === l.programId).sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
      const r = setOnboardingStep(learnerId, step, true, { cohortId: cohort?.id });
      if (!r.ok) return toast.error(r.error);
      toast.success(`Allocated ${fullName(l)} to ${cohort?.name}`);
      return;
    }
    const r = setOnboardingStep(learnerId, step, !currentlyDone);
    if (!r.ok) return toast.error(r.error);
    toast.success(`${fullName(l)}: ${currentlyDone ? "reverted" : "completed"} ${step}`);
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Onboarding Workflow"
        description="Track every learner across the 7 sequential onboarding stages from Registration to LMS Access."
        actions={<ScopeFilters db={db} value={scope} onChange={setScope} compact />}
      />

      {/* 7-step visual pipeline strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
        {stepCounts.map((s, i) => (
          <Card key={s.key} className="p-3">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span className="font-semibold text-blue-600">Step {i + 1}</span>
              <span className="tabular-nums font-medium text-slate-700">{pct(s.pct)}</span>
            </div>
            <div className="mt-1 text-xs font-medium text-slate-900 truncate" title={s.label}>
              {s.short}
            </div>
            <div className="mt-1.5 text-lg font-semibold text-slate-900 tabular-nums">{s.count}</div>
            <Progress value={s.pct} className="mt-2 h-1" indicatorClassName="bg-blue-600" />
          </Card>
        ))}
      </div>

      {/* Filters */}
      <Card className="p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search learner…"
              className="h-8 pl-8 text-xs"
            />
          </div>
          <Select
            value={statusFilter}
            onValueChange={(v) => {
              setStatusFilter(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="h-8 w-48 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="incomplete">Incomplete onboarding</SelectItem>
              <SelectItem value="stalled">Stalled (&gt; 7 days)</SelectItem>
              <SelectItem value="complete">Fully onboarded (7/7)</SelectItem>
              <SelectItem value="all">All active learners</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="text-xs text-slate-500">Click any unlocked step pill to toggle completion directly.</div>
      </Card>

      {/* Matrix table */}
      <Card className="overflow-hidden">
        {pageRows.length === 0 ? (
          <EmptyState
            icon={<ClipboardCheck className="h-5 w-5" />}
            title="No learners in this view"
            description="Switch the filter to view all learners or completed onboarding records."
          />
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Learner</TableHead>
                  <TableHead>Progress</TableHead>
                  {ONBOARDING_STEPS.map((s, i) => (
                    <TableHead key={s.key} className="text-center">
                      {i + 1}. {s.short}
                    </TableHead>
                  ))}
                  <TableHead className="w-28">Quick action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageRows.map((l) => {
                  const st = idx.stats.get(l.id)!;
                  const prog = idx.programById.get(l.programId);
                  return (
                    <TableRow key={l.id}>
                      <TableCell className="min-w-[175px]">
                        <Link to={`/learners/${l.id}`} className="font-medium text-slate-900 hover:text-blue-600 block">
                          {fullName(l)}
                        </Link>
                        <div className="text-[11px] text-slate-500">
                          {l.id} · {prog?.code}
                        </div>
                      </TableCell>
                      <TableCell className="min-w-[95px]">
                        <div className="text-[11px] font-medium text-slate-700 tabular-nums mb-1">
                          {st.onboardingCompleted}/7 ({st.onboardingPct}%)
                        </div>
                        <Progress value={st.onboardingPct} indicatorClassName={st.onboardingComplete ? "bg-emerald-500" : "bg-blue-600"} />
                      </TableCell>
                      {ONBOARDING_STEPS.map((step, i) => {
                        const done = !!l.onboarding[step.key];
                        const prevDone = i === 0 || !!l.onboarding[ONBOARDING_STEPS[i - 1]!.key];
                        const disabled = step.key === "registration" || (!done && !prevDone);
                        return (
                          <TableCell key={step.key} className="text-center">
                            <button
                              disabled={disabled}
                              onClick={() => handleToggle(l.id, step.key, done)}
                              title={done ? `Completed — click to revert ${step.label}` : prevDone ? `Complete ${step.label}` : `Complete previous step first`}
                              className={`inline-flex h-7 w-7 items-center justify-center rounded-full border transition-colors ${
                                done
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                  : prevDone
                                    ? "border-blue-300 bg-blue-50/70 text-blue-600 hover:bg-blue-100"
                                    : "border-slate-200 bg-slate-50 text-slate-300 cursor-not-allowed"
                              }`}
                            >
                              {done ? <Check className="h-3.5 w-3.5 stroke-[2.5]" /> : <span className="text-[10px] font-semibold">{i + 1}</span>}
                            </button>
                          </TableCell>
                        );
                      })}
                      <TableCell>
                        {st.onboardingComplete ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Done
                          </span>
                        ) : (
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => {
                              const r = advanceOnboarding([l.id], "lmsAccess");
                              if (r.errors.length) return toast.error(r.errors[0]);
                              toast.success(`Completed all remaining onboarding steps for ${fullName(l)}`);
                            }}
                          >
                            <FastForward className="h-3 w-3" /> Complete all
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <Pagination page={page} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage} />
          </>
        )}
      </Card>
    </div>
  );
}
