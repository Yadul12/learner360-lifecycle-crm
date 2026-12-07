import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Award, CheckCircle2, Circle, Clock, Download, FileBadge2, Printer, Search, ShieldCheck } from "lucide-react";
import { useData } from "@/store/derived";
import { approveCertification, issueCertificates, revokeCertification } from "@/store/actions";
import { exportCSV, exportExcel } from "@/lib/export";
import { fmtDate, fullName, num, pct } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/controls";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { EmptyState, KpiCard, PageHeader, Pagination } from "@/components/shared/common";
import { EMPTY_SCOPE, ScopeFilters, matchesScope, type ScopeFilter } from "@/components/shared/scope-filters";
import { CertBadge } from "@/components/shared/status-badges";

const PAGE_SIZE = 20;

export function CertificationsPage() {
  const { db, idx } = useData();
  const [params] = useSearchParams();
  const [scope, setScope] = useState<ScopeFilter>(EMPTY_SCOPE);
  const [statusFilter, setStatusFilter] = useState(params.get("status") ?? "ready_all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [previewId, setPreviewId] = useState<string | null>(null);

  const scoped = useMemo(() => db.learners.filter((l) => matchesScope(l, scope)), [db.learners, scope]);

  const counts = useMemo(() => {
    const c = { Eligible: 0, Approved: 0, Issued: 0, "In progress": 0, "Not eligible": 0 };
    for (const l of scoped) c[idx.stats.get(l.id)!.certificationStatus]++;
    return c;
  }, [scoped, idx.stats]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const order = { Eligible: 0, Approved: 1, Issued: 2, "In progress": 3, "Not eligible": 4 };
    return scoped
      .map((l) => ({ learner: l, stats: idx.stats.get(l.id)! }))
      .filter(({ learner, stats }) => {
        if (statusFilter === "ready_all" && !["Eligible", "Approved", "Issued"].includes(stats.certificationStatus)) return false;
        if (statusFilter !== "all" && statusFilter !== "ready_all" && stats.certificationStatus !== statusFilter) return false;
        if (q && !`${learner.id} ${learner.firstName} ${learner.lastName} ${learner.certification.certificateNo ?? ""}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => order[a.stats.certificationStatus] - order[b.stats.certificationStatus]);
  }, [scoped, idx.stats, statusFilter, search]);

  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const cs = db.settings.certification;

  const previewLearner = previewId ? idx.learnerById.get(previewId) : null;

  function handleExport(kind: "csv" | "xlsx") {
    const data = rows.map(({ learner, stats }) => ({
      "Learner ID": learner.id,
      Name: fullName(learner),
      Program: idx.programById.get(learner.programId)?.name ?? "",
      Cohort: learner.cohortId ? idx.cohortById.get(learner.cohortId)?.name ?? "" : "",
      "Attendance %": stats.attendancePct ?? "",
      "Assignment Completion %": stats.assignmentCompletionPct ?? "",
      "Average Score %": stats.averageScore ?? "",
      "Outstanding Conditions": stats.certificationConditions.filter((c) => !c.met).map((c) => c.label).join("; ") || "None",
      Status: stats.certificationStatus,
      "Approved Date": fmtDate(learner.certification.approvedAt),
      "Issued Date": fmtDate(learner.certification.issuedAt),
      "Certificate No": learner.certification.certificateNo ?? "",
    }));
    if (kind === "csv") exportCSV("learner360-certifications", data);
    else void exportExcel("learner360-certifications", data);
    toast.success(`Exported ${data.length} certification records`);
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Certification Management"
        description={`Eligibility rules: Attendance ≥ ${cs.minAttendance}% · Assignments ≥ ${cs.minAssignmentCompletion}% · Avg score ≥ ${cs.minAverageScore}%${cs.requireOnboardingComplete ? " · Onboarding complete" : ""}${cs.requireNoOpenBlockingTickets ? " · No blocking tickets" : ""}`}
        actions={
          <>
            <ScopeFilters db={db} value={scope} onChange={(s) => { setScope(s); setPage(1); }} compact />
            <Button variant="outline" size="sm" onClick={() => handleExport("csv")}>
              <Download className="h-3.5 w-3.5" /> CSV
            </Button>
            <Button variant="outline" size="sm" onClick={() => handleExport("xlsx")}>
              <Download className="h-3.5 w-3.5" /> Excel
            </Button>
          </>
        }
      />

      {/* Readiness KPI cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <KpiCard label="Eligible (awaiting approval)" value={num(counts.Eligible)} sub="All conditions met" icon={<ShieldCheck className="h-4 w-4" />} tone="blue" />
        <KpiCard label="Approved (ready to issue)" value={num(counts.Approved)} sub="Pending certificate issuance" icon={<FileBadge2 className="h-4 w-4" />} tone="amber" />
        <KpiCard label="Certificates issued" value={num(counts.Issued)} sub="Completed & verified" icon={<Award className="h-4 w-4" />} tone="green" />
        <KpiCard label="In progress" value={num(counts["In progress"])} sub={`${counts["Not eligible"]} not yet eligible`} icon={<Clock className="h-4 w-4" />} tone="default" />
      </div>

      {/* Filters */}
      <Card className="p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search learner or cert number…" className="h-8 pl-8 text-xs" />
          </div>
          <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
            <SelectTrigger className="h-8 w-52 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ready_all">Eligible, Approved &amp; Issued ({counts.Eligible + counts.Approved + counts.Issued})</SelectItem>
              <SelectItem value="Eligible">Eligible ({counts.Eligible})</SelectItem>
              <SelectItem value="Approved">Approved ({counts.Approved})</SelectItem>
              <SelectItem value="Issued">Issued ({counts.Issued})</SelectItem>
              <SelectItem value="In progress">In progress ({counts["In progress"]})</SelectItem>
              <SelectItem value="all">All learners ({scoped.length})</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {selected.size > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-blue-700">{selected.size} selected</span>
            <Button
              size="xs"
              variant="outline"
              onClick={() => {
                const r = approveCertification([...selected]);
                if (!r.ok) return toast.error(r.error);
                toast.success(`Approved ${r.value} eligible learner${r.value > 1 ? "s" : ""}`);
                setSelected(new Set());
              }}
            >
              Approve eligible
            </Button>
            <Button
              size="xs"
              onClick={() => {
                const r = issueCertificates([...selected]);
                if (!r.ok) return toast.error(r.error);
                toast.success(`Issued ${r.value} certificate${r.value > 1 ? "s" : ""}`);
                setSelected(new Set());
              }}
            >
              Issue approved
            </Button>
          </div>
        )}
      </Card>

      {/* Table */}
      <Card className="overflow-hidden">
        {pageRows.length === 0 ? (
          <EmptyState icon={<Award className="h-5 w-5" />} title="No learners in this certification stage" />
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox
                      checked={pageRows.length > 0 && pageRows.every((r) => selected.has(r.learner.id))}
                      onCheckedChange={(ch) => {
                        const next = new Set(selected);
                        for (const r of pageRows) ch ? next.add(r.learner.id) : next.delete(r.learner.id);
                        setSelected(next);
                      }}
                    />
                  </TableHead>
                  <TableHead>Learner &amp; Cohort</TableHead>
                  <TableHead>Metrics</TableHead>
                  <TableHead>Conditions Checklist</TableHead>
                  <TableHead>Status / Cert No.</TableHead>
                  <TableHead className="w-40">Workflow Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageRows.map(({ learner, stats }) => {
                  const cohort = learner.cohortId ? idx.cohortById.get(learner.cohortId) : null;
                  const outstanding = stats.certificationConditions.filter((c) => !c.met);
                  return (
                    <TableRow key={learner.id}>
                      <TableCell>
                        <Checkbox
                          checked={selected.has(learner.id)}
                          onCheckedChange={(ch) => {
                            const next = new Set(selected);
                            ch ? next.add(learner.id) : next.delete(learner.id);
                            setSelected(next);
                          }}
                        />
                      </TableCell>
                      <TableCell>
                        <Link to={`/learners/${learner.id}`} className="font-medium text-slate-900 hover:text-blue-600 block">
                          {fullName(learner)}
                        </Link>
                        <div className="text-[11px] text-slate-500">
                          {learner.id} · {cohort?.name ?? "Unallocated"}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs tabular-nums whitespace-nowrap space-y-0.5 text-slate-600">
                        <div>Attendance: <strong className="text-slate-900">{pct(stats.attendancePct)}</strong></div>
                        <div>Assignments: <strong className="text-slate-900">{pct(stats.assignmentCompletionPct)}</strong></div>
                        <div>Avg score: <strong className="text-slate-900">{pct(stats.averageScore, 1)}</strong></div>
                      </TableCell>
                      <TableCell className="max-w-xs">
                        {outstanding.length === 0 ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" /> All {stats.certificationConditions.length} requirements met
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {outstanding.map((c) => (
                              <Badge key={c.key} variant="outline" className="text-[10px] text-slate-600">
                                <Circle className="h-2.5 w-2.5 text-amber-500" /> {c.label}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <CertBadge status={stats.certificationStatus} />
                        {learner.certification.certificateNo && (
                          <div className="mt-1 font-mono text-[11px] text-slate-600">{learner.certification.certificateNo}</div>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          {stats.certificationStatus === "Eligible" && (
                            <Button
                              size="xs"
                              onClick={() => {
                                const r = approveCertification([learner.id]);
                                if (!r.ok) return toast.error(r.error);
                                toast.success(`Approved ${fullName(learner)}`);
                              }}
                            >
                              Approve
                            </Button>
                          )}
                          {stats.certificationStatus === "Approved" && (
                            <Button
                              size="xs"
                              onClick={() => {
                                const r = issueCertificates([learner.id]);
                                if (!r.ok) return toast.error(r.error);
                                toast.success(`Certificate issued for ${fullName(learner)}`);
                              }}
                            >
                              Issue cert
                            </Button>
                          )}
                          {stats.certificationStatus === "Issued" && (
                            <Button variant="outline" size="xs" onClick={() => setPreviewId(learner.id)}>
                              View cert
                            </Button>
                          )}
                          {(stats.certificationStatus === "Approved" || stats.certificationStatus === "Issued") && (
                            <Button
                              variant="ghost"
                              size="xs"
                              className="text-slate-500"
                              onClick={() => {
                                revokeCertification(learner.id, "Reopened for audit");
                                toast.success("Certification status reset");
                              }}
                            >
                              Revoke
                            </Button>
                          )}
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

      {/* Certificate preview modal */}
      <Dialog open={!!previewLearner} onOpenChange={(o) => !o && setPreviewId(null)}>
        <DialogContent className="max-w-xl">
          {previewLearner && (
            <>
              <div className="rounded-lg border-4 border-double border-navy-800 p-8 text-center space-y-4 bg-white">
                <div className="text-xs uppercase tracking-[0.2em] text-slate-500">
                  {idx.universityById.get(previewLearner.universityId)?.name}
                </div>
                <div className="text-2xl font-bold text-navy-900">Certificate of Completion</div>
                <p className="text-xs text-slate-500">Awarded to</p>
                <div className="text-xl font-semibold text-blue-700">{fullName(previewLearner)}</div>
                <p className="text-xs text-slate-600 max-w-md mx-auto">
                  in recognition of successfully fulfilling all academic, attendance, and assessment criteria for{" "}
                  <strong className="text-slate-900">{idx.programById.get(previewLearner.programId)?.name}</strong>.
                </p>
                <div className="pt-4 flex items-center justify-between text-[11px] text-slate-500 border-t border-slate-200">
                  <span>Certificate No: {previewLearner.certification.certificateNo}</span>
                  <span>Issued: {fmtDate(previewLearner.certification.issuedAt)}</span>
                </div>
              </div>
              <DialogFooter className="no-print">
                <Button variant="outline" onClick={() => window.print()}>
                  <Printer className="h-3.5 w-3.5" /> Print
                </Button>
                <Button onClick={() => setPreviewId(null)}>Close</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
