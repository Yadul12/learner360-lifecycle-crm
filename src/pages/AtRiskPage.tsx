import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Download, LifeBuoy, Mail, Search, ShieldAlert, SlidersHorizontal } from "lucide-react";
import type { RiskSettings } from "@/types";
import { useData } from "@/store/derived";
import { useDB } from "@/store/db";
import { assignOwner } from "@/store/actions";
import { RISK_RULE_LABELS, RULE_TEMPLATE } from "@/lib/derive";
import { exportCSV } from "@/lib/export";
import { fullName, num, pct } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, KpiCard, PageHeader, Pagination } from "@/components/shared/common";
import { EMPTY_SCOPE, ScopeFilters, matchesScope, type ScopeFilter } from "@/components/shared/scope-filters";
import { RiskBadge } from "@/components/shared/status-badges";
import { ComposeMessageModal } from "@/components/modals/ComposeMessageModal";
import { TicketFormModal } from "@/components/modals/TicketFormModal";
import { DEFAULT_SETTINGS } from "@/data/seed";

const PAGE_SIZE = 20;

export function AtRiskPage() {
  const { db, idx } = useData();
  const updateSettings = useDB((s) => s.updateSettings);
  const [params] = useSearchParams();

  const [scope, setScope] = useState<ScopeFilter>(EMPTY_SCOPE);
  const [level, setLevel] = useState(params.get("level") ?? "flagged");
  const [ruleFilter, setRuleFilter] = useState("all");
  const [ownerFilter, setOwnerFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [configOpen, setConfigOpen] = useState(false);
  const [draft, setDraft] = useState<RiskSettings>(db.settings.risk);
  const [msgTarget, setMsgTarget] = useState<{ ids: string[]; category?: ReturnType<() => typeof RULE_TEMPLATE[string]> } | null>(null);
  const [ticketLearnerId, setTicketLearnerId] = useState<string | null>(null);

  useEffect(() => {
    setDraft(db.settings.risk);
  }, [db.settings.risk]);

  const scoped = useMemo(() => db.learners.filter((l) => matchesScope(l, scope)), [db.learners, scope]);

  const tally = useMemo(() => {
    let high = 0;
    let medium = 0;
    let low = 0;
    let unassessed = 0;
    for (const l of scoped) {
      const r = idx.stats.get(l.id)!.risk;
      if (r === "High") high++;
      else if (r === "Medium") medium++;
      else if (r === "Low") low++;
      else unassessed++;
    }
    return { high, medium, low, unassessed };
  }, [scoped, idx.stats]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rank = { High: 3, Medium: 2, Low: 1, "Not assessed": 0 };
    return scoped
      .map((l) => ({ learner: l, stats: idx.stats.get(l.id)! }))
      .filter(({ learner, stats }) => {
        if (level === "flagged" && stats.risk !== "High" && stats.risk !== "Medium") return false;
        if (level !== "flagged" && level !== "all" && stats.risk !== level) return false;
        if (ruleFilter !== "all" && !stats.riskReasons.some((r) => r.rule === ruleFilter)) return false;
        if (ownerFilter !== "all" && (learner.ownerId ?? "none") !== ownerFilter) return false;
        if (q && !`${learner.id} ${learner.firstName} ${learner.lastName} ${learner.email}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => rank[b.stats.risk] - rank[a.stats.risk] || b.stats.riskReasons.length - a.stats.riskReasons.length);
  }, [scoped, idx.stats, level, ruleFilter, ownerFilter, search]);

  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const staff = useMemo(
    () => db.faculty.filter((f) => f.role === "Learner Success Coordinator" || f.role === "Program Manager"),
    [db.faculty],
  );

  function saveThresholds(e: React.FormEvent) {
    e.preventDefault();
    if (draft.highAttendanceBelow >= draft.mediumAttendanceBelow) {
      return toast.error("High-risk attendance threshold must be lower than Medium-risk threshold");
    }
    updateSettings({ risk: draft });
    toast.success("Risk thresholds updated — all learner classifications recalculated");
    setConfigOpen(false);
  }

  function handleExport() {
    exportCSV(
      "learner360-at-risk",
      rows.map(({ learner, stats }) => ({
        "Learner ID": learner.id,
        Name: fullName(learner),
        Email: learner.email,
        Cohort: learner.cohortId ? idx.cohortById.get(learner.cohortId)?.name ?? "" : "",
        "Risk Level": stats.risk,
        "Reasons": stats.riskReasons.map((r) => r.detail).join(" | "),
        "Attendance %": stats.attendancePct ?? "",
        "Days Inactive": stats.daysInactive ?? "",
        "Missing Assignments": stats.missingCount,
        "Overdue Assignments": stats.overdueCount,
        "Recommended Action": stats.recommendedAction,
        Owner: learner.ownerId ? idx.facultyById.get(learner.ownerId)?.name ?? "" : "Unassigned",
      })),
    );
    toast.success(`Exported ${rows.length} at-risk rows`);
  }

  const rs = db.settings.risk;

  return (
    <div className="space-y-4">
      <PageHeader
        title="At-Risk Learner Engine"
        description="Transparent, configurable rule-based risk classification with supporting metrics and recommended follow-up actions."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={handleExport}>
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button size="sm" onClick={() => setConfigOpen(true)}>
              <SlidersHorizontal className="h-3.5 w-3.5" /> Configure thresholds
            </Button>
          </>
        }
      />

      {/* Active rule summary banner */}
      <Card className="p-3.5 bg-slate-50/80 border-slate-200">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="rounded-md border border-red-200 bg-white p-2.5">
            <div className="font-semibold text-red-700 flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-red-500" /> High Risk Rules (any match)
            </div>
            <ul className="mt-1 text-slate-600 space-y-0.5 list-disc list-inside">
              <li>Attendance &lt; {rs.highAttendanceBelow}% (min {rs.minSessionsForAttendance} sessions)</li>
              <li>No learner activity for ≥ {rs.inactivityDaysHigh} days</li>
              <li>≥ {rs.missingAssignmentsHigh} missing assignments</li>
            </ul>
          </div>
          <div className="rounded-md border border-amber-200 bg-white p-2.5">
            <div className="font-semibold text-amber-800 flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-amber-500" /> Medium Risk Rules (any match)
            </div>
            <ul className="mt-1 text-slate-600 space-y-0.5 list-disc list-inside">
              <li>
                Attendance {rs.highAttendanceBelow}%–{rs.mediumAttendanceBelow - 1}%
              </li>
              <li>Recent 14d activity &lt; {rs.decliningEngagementPct}% of prior 14d</li>
              <li>≥ {rs.overdueAssignmentsMedium} overdue assignment(s)</li>
            </ul>
          </div>
          <div className="rounded-md border border-emerald-200 bg-white p-2.5">
            <div className="font-semibold text-emerald-700 flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500" /> Low Risk Criteria
            </div>
            <ul className="mt-1 text-slate-600 space-y-0.5 list-disc list-inside">
              <li>Attendance ≥ {rs.mediumAttendanceBelow}%</li>
              <li>Consistent recent engagement</li>
              <li>No overdue or missing assignments</li>
            </ul>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <KpiCard label="High risk" value={num(tally.high)} sub="Immediate intervention needed" icon={<ShieldAlert className="h-4 w-4" />} tone="red" />
        <KpiCard label="Medium risk" value={num(tally.medium)} sub="Early warning monitoring" icon={<AlertTriangle className="h-4 w-4" />} tone="amber" />
        <KpiCard label="Low risk (healthy)" value={num(tally.low)} sub="Meeting all thresholds" icon={<CheckCircle2 className="h-4 w-4" />} tone="green" />
        <KpiCard label="Not assessed" value={num(tally.unassessed)} sub="Pre-enrolment / inactive status" icon={<SlidersHorizontal className="h-4 w-4" />} tone="default" />
      </div>

      {/* Filters */}
      <Card className="p-3 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search learner…" className="h-8 pl-8 text-xs" />
          </div>
          <ScopeFilters db={db} value={scope} onChange={(s) => { setScope(s); setPage(1); }} compact />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={level} onValueChange={(v) => { setLevel(v); setPage(1); }}>
            <SelectTrigger className="h-8 w-44 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="flagged">High + Medium ({tally.high + tally.medium})</SelectItem>
              <SelectItem value="High">High risk only ({tally.high})</SelectItem>
              <SelectItem value="Medium">Medium risk only ({tally.medium})</SelectItem>
              <SelectItem value="Low">Low risk ({tally.low})</SelectItem>
              <SelectItem value="all">All learners</SelectItem>
            </SelectContent>
          </Select>

          <Select value={ruleFilter} onValueChange={(v) => { setRuleFilter(v); setPage(1); }}>
            <SelectTrigger className="h-8 w-48 text-xs">
              <SelectValue placeholder="Filter by rule" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All triggered rules</SelectItem>
              {Object.entries(RISK_RULE_LABELS).map(([k, lbl]) => (
                <SelectItem key={k} value={k}>
                  {lbl}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={ownerFilter} onValueChange={(v) => { setOwnerFilter(v); setPage(1); }}>
            <SelectTrigger className="h-8 w-48 text-xs">
              <SelectValue placeholder="All owners" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All follow-up owners</SelectItem>
              {staff.map((f) => (
                <SelectItem key={f.id} value={f.id}>
                  {f.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </Card>

      {/* Flagged learners table */}
      <Card className="overflow-hidden">
        {pageRows.length === 0 ? (
          <EmptyState icon={<CheckCircle2 className="h-5 w-5" />} title="No learners match these risk criteria" />
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Learner &amp; Cohort</TableHead>
                  <TableHead>Risk</TableHead>
                  <TableHead>Classification Reason(s)</TableHead>
                  <TableHead>Supporting Metrics</TableHead>
                  <TableHead>Recommended Next Action</TableHead>
                  <TableHead>Follow-Up Owner</TableHead>
                  <TableHead className="w-24">Act</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageRows.map(({ learner, stats }) => {
                  const cohort = learner.cohortId ? idx.cohortById.get(learner.cohortId) : null;
                  return (
                    <TableRow key={learner.id}>
                      <TableCell className="min-w-[165px]">
                        <Link to={`/learners/${learner.id}`} className="font-medium text-slate-900 hover:text-blue-600 block">
                          {fullName(learner)}
                        </Link>
                        <div className="text-[11px] text-slate-500">
                          {learner.id} · {cohort?.name ?? "Unallocated"}
                        </div>
                      </TableCell>
                      <TableCell>
                        <RiskBadge risk={stats.risk} />
                      </TableCell>
                      <TableCell className="max-w-[260px]">
                        {stats.riskReasons.length === 0 ? (
                          <span className="text-xs text-slate-400">No risk rules triggered</span>
                        ) : (
                          <div className="space-y-1">
                            {stats.riskReasons.map((r) => (
                              <div key={r.rule} className="text-xs leading-snug text-slate-700">
                                <Badge variant={r.level === "High" ? "danger" : "warning"} className="mr-1 text-[10px]">
                                  {RISK_RULE_LABELS[r.rule] ?? r.rule}
                                </Badge>
                                <span>{r.detail}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-slate-600 tabular-nums space-y-0.5">
                        <div>Attendance: <strong className="text-slate-900">{pct(stats.attendancePct)}</strong></div>
                        <div>Inactive: <strong className="text-slate-900">{stats.daysInactive !== null ? `${stats.daysInactive}d` : "—"}</strong></div>
                        <div>
                          Missing / Overdue: <strong className="text-slate-900">{stats.missingCount} / {stats.overdueCount}</strong>
                        </div>
                      </TableCell>
                      <TableCell className="max-w-[230px] text-xs text-slate-600 leading-snug">{stats.recommendedAction}</TableCell>
                      <TableCell className="min-w-[155px]">
                        <Select
                          value={learner.ownerId ?? "none"}
                          onValueChange={(v) => {
                            if (v === "none") return;
                            assignOwner([learner.id], v);
                            toast.success(`Assigned follow-up owner for ${fullName(learner)}`);
                          }}
                        >
                          <SelectTrigger className="h-7 text-xs">
                            <SelectValue placeholder="Unassigned" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none" disabled>Unassigned</SelectItem>
                            {staff.map((f) => (
                              <SelectItem key={f.id} value={f.id}>
                                {f.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-7 w-7"
                            title="Prepare intervention message"
                            onClick={() =>
                              setMsgTarget({
                                ids: [learner.id],
                                category: stats.riskReasons[0] ? RULE_TEMPLATE[stats.riskReasons[0].rule] : "Inactivity follow-up",
                              })
                            }
                          >
                            <Mail className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-7 w-7"
                            title="Raise support ticket"
                            onClick={() => setTicketLearnerId(learner.id)}
                          >
                            <LifeBuoy className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <Pagination page={page} pageSize={PAGE_SIZE} total={rows.length} onPageChange={setPage} />
          </>
        )}
      </Card>

      {/* Configure thresholds dialog */}
      <Dialog open={configOpen} onOpenChange={setConfigOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Configure At-Risk Classification Thresholds</DialogTitle>
            <DialogDescription>Adjust rule thresholds to match institutional policy. Changes recalculate all 500+ learners immediately.</DialogDescription>
          </DialogHeader>
          <form onSubmit={saveThresholds} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>High risk: attendance below (%)</Label>
                <Input type="number" min={10} max={90} value={draft.highAttendanceBelow} onChange={(e) => setDraft({ ...draft, highAttendanceBelow: Number(e.target.value) })} />
              </div>
              <div className="space-y-1">
                <Label>Medium risk: attendance below (%)</Label>
                <Input type="number" min={20} max={95} value={draft.mediumAttendanceBelow} onChange={(e) => setDraft({ ...draft, mediumAttendanceBelow: Number(e.target.value) })} />
              </div>
              <div className="space-y-1">
                <Label>High risk: inactivity days (≥)</Label>
                <Input type="number" min={3} max={60} value={draft.inactivityDaysHigh} onChange={(e) => setDraft({ ...draft, inactivityDaysHigh: Number(e.target.value) })} />
              </div>
              <div className="space-y-1">
                <Label>High risk: missing assignments (≥)</Label>
                <Input type="number" min={1} max={10} value={draft.missingAssignmentsHigh} onChange={(e) => setDraft({ ...draft, missingAssignmentsHigh: Number(e.target.value) })} />
              </div>
              <div className="space-y-1">
                <Label>Medium risk: overdue assignments (≥)</Label>
                <Input type="number" min={1} max={10} value={draft.overdueAssignmentsMedium} onChange={(e) => setDraft({ ...draft, overdueAssignmentsMedium: Number(e.target.value) })} />
              </div>
              <div className="space-y-1">
                <Label>Declining engagement ratio (&lt; %)</Label>
                <Input type="number" min={10} max={90} value={draft.decliningEngagementPct} onChange={(e) => setDraft({ ...draft, decliningEngagementPct: Number(e.target.value) })} />
              </div>
            </div>
            <DialogFooter className="sm:justify-between">
              <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(DEFAULT_SETTINGS.risk)}>
                Restore defaults
              </Button>
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => setConfigOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit">Apply thresholds</Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ComposeMessageModal
        open={!!msgTarget}
        onOpenChange={(o) => !o && setMsgTarget(null)}
        learnerIds={msgTarget?.ids ?? []}
        defaultCategory={msgTarget?.category}
      />
      <TicketFormModal
        open={!!ticketLearnerId}
        onOpenChange={(o) => !o && setTicketLearnerId(null)}
        defaultLearnerId={ticketLearnerId ?? undefined}
      />
    </div>
  );
}
