import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import {
  ArrowUpDown,
  Bookmark,
  Download,
  Edit,
  Eye,
  LifeBuoy,
  Mail,
  MoreHorizontal,
  Plus,
  Search,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import type { Learner } from "@/types";
import { useData } from "@/store/derived";
import { assignOwner, deleteLearners, deleteView, saveView, setLearnerStatus } from "@/store/actions";
import { exportCSV, exportExcel } from "@/lib/export";
import { fmtDate, fullName, pct } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Checkbox, Progress } from "@/components/ui/controls";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog, EmptyState, PageHeader, Pagination } from "@/components/shared/common";
import { EMPTY_SCOPE, ScopeFilters, matchesScope, type ScopeFilter } from "@/components/shared/scope-filters";
import { CertBadge, EngagementBadge, RiskBadge } from "@/components/shared/status-badges";
import { LearnerFormModal } from "@/components/modals/LearnerFormModal";
import { CsvImportModal } from "@/components/modals/CsvImportModal";
import { ComposeMessageModal } from "@/components/modals/ComposeMessageModal";
import { TicketFormModal } from "@/components/modals/TicketFormModal";

type SortKey = "id" | "name" | "enrolmentDate" | "onboarding" | "attendance" | "completion" | "risk";

const PAGE_SIZE = 25;

export function LearnersPage() {
  const { db, idx } = useData();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const [search, setSearch] = useState(params.get("q") ?? "");
  const [scope, setScope] = useState<ScopeFilter>({
    universityId: params.get("university") ?? "all",
    programId: params.get("program") ?? "all",
    cohortId: params.get("cohort") ?? "all",
  });
  const [riskFilter, setRiskFilter] = useState(params.get("risk") ?? "all");
  const [engagementFilter, setEngagementFilter] = useState(params.get("engagement") ?? "all");
  const [onboardingFilter, setOnboardingFilter] = useState(params.get("onboarding") ?? "all");
  const [certFilter, setCertFilter] = useState(params.get("cert") ?? "all");
  const [statusFilter, setStatusFilter] = useState(params.get("status") ?? "all");
  const [sortKey, setSortKey] = useState<SortKey>("id");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  // Modals
  const [formOpen, setFormOpen] = useState(false);
  const [editingLearner, setEditingLearner] = useState<Learner | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [messageIds, setMessageIds] = useState<string[] | null>(null);
  const [ticketLearnerId, setTicketLearnerId] = useState<string | undefined>(undefined);
  const [ticketOpen, setTicketOpen] = useState(false);
  const [deleteIds, setDeleteIds] = useState<string[] | null>(null);
  const [saveViewOpen, setSaveViewOpen] = useState(false);
  const [viewName, setViewName] = useState("");
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignOwnerId, setAssignOwnerId] = useState("");

  useEffect(() => {
    const cohort = params.get("cohort");
    const eng = params.get("engagement");
    const risk = params.get("risk");
    if (cohort) setScope((s) => ({ ...s, cohortId: cohort }));
    if (eng) setEngagementFilter(eng);
    if (risk) setRiskFilter(risk);
  }, [params]);

  const savedViews = useMemo(() => db.savedViews.filter((v) => v.page === "learners"), [db.savedViews]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const riskRank = { High: 3, Medium: 2, Low: 1, "Not assessed": 0 };
    const list = db.learners.filter((l) => {
      if (!matchesScope(l, scope)) return false;
      const s = idx.stats.get(l.id)!;
      if (riskFilter !== "all" && s.risk !== riskFilter) return false;
      if (engagementFilter !== "all" && s.engagementStatus !== engagementFilter) return false;
      if (onboardingFilter === "complete" && !s.onboardingComplete) return false;
      if (onboardingFilter === "incomplete" && s.onboardingComplete) return false;
      if (certFilter !== "all" && s.certificationStatus !== certFilter) return false;
      if (statusFilter !== "all" && l.status !== statusFilter) return false;
      if (q) {
        const hay = `${l.id} ${l.firstName} ${l.lastName} ${l.email} ${l.phone} ${l.city}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const dir = sortDir === "asc" ? 1 : -1;
    list.sort((a, b) => {
      const sa = idx.stats.get(a.id)!;
      const sb = idx.stats.get(b.id)!;
      switch (sortKey) {
        case "name":
          return fullName(a).localeCompare(fullName(b)) * dir;
        case "enrolmentDate":
          return (a.enrolmentDate ?? "").localeCompare(b.enrolmentDate ?? "") * dir;
        case "onboarding":
          return (sa.onboardingPct - sb.onboardingPct) * dir;
        case "attendance":
          return ((sa.attendancePct ?? -1) - (sb.attendancePct ?? -1)) * dir;
        case "completion":
          return ((sa.assignmentCompletionPct ?? -1) - (sb.assignmentCompletionPct ?? -1)) * dir;
        case "risk":
          return (riskRank[sa.risk] - riskRank[sb.risk]) * dir;
        default:
          return a.id.localeCompare(b.id) * dir;
      }
    });
    return list;
  }, [db.learners, scope, riskFilter, engagementFilter, onboardingFilter, certFilter, statusFilter, search, sortKey, sortDir, idx.stats]);

  useEffect(() => setPage(1), [search, scope, riskFilter, engagementFilter, onboardingFilter, certFilter, statusFilter]);

  const pageRows = useMemo(() => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), [filtered, page]);
  const allOnPageSelected = pageRows.length > 0 && pageRows.every((r) => selected.has(r.id));

  function toggleSort(k: SortKey) {
    if (sortKey === k) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(k);
      setSortDir(k === "risk" || k === "attendance" ? "desc" : "asc");
    }
  }

  function applySavedView(filters: Record<string, string>) {
    setScope({
      universityId: filters.university ?? "all",
      programId: filters.program ?? "all",
      cohortId: filters.cohort ?? "all",
    });
    setRiskFilter(filters.risk ?? "all");
    setEngagementFilter(filters.engagement ?? "all");
    setOnboardingFilter(filters.onboarding ?? "all");
    setCertFilter(filters.cert ?? "all");
    setStatusFilter(filters.status ?? "all");
    setSearch(filters.q ?? "");
  }

  function clearAllFilters() {
    setScope(EMPTY_SCOPE);
    setRiskFilter("all");
    setEngagementFilter("all");
    setOnboardingFilter("all");
    setCertFilter("all");
    setStatusFilter("all");
    setSearch("");
    setParams({});
  }

  function currentFilterMap() {
    const f: Record<string, string> = {};
    if (scope.universityId !== "all") f.university = scope.universityId;
    if (scope.programId !== "all") f.program = scope.programId;
    if (scope.cohortId !== "all") f.cohort = scope.cohortId;
    if (riskFilter !== "all") f.risk = riskFilter;
    if (engagementFilter !== "all") f.engagement = engagementFilter;
    if (onboardingFilter !== "all") f.onboarding = onboardingFilter;
    if (certFilter !== "all") f.cert = certFilter;
    if (statusFilter !== "all") f.status = statusFilter;
    if (search.trim()) f.q = search.trim();
    return f;
  }

  function exportRows(kind: "csv" | "xlsx") {
    const rows = filtered.map((l) => {
      const s = idx.stats.get(l.id)!;
      return {
        "Learner ID": l.id,
        "Full Name": fullName(l),
        Email: l.email,
        Phone: l.phone,
        University: idx.universityById.get(l.universityId)?.name ?? "",
        Program: idx.programById.get(l.programId)?.name ?? "",
        Cohort: l.cohortId ? idx.cohortById.get(l.cohortId)?.name ?? "" : "Unallocated",
        "Enrolment Date": fmtDate(l.enrolmentDate),
        "Onboarding Progress": `${s.onboardingCompleted}/7 (${s.onboardingPct}%)`,
        "Attendance %": s.attendancePct ?? "",
        "Assignment Completion %": s.assignmentCompletionPct ?? "",
        "Average Score %": s.averageScore ?? "",
        "Engagement Status": s.engagementStatus,
        "Risk Level": s.risk,
        "Certification Status": s.certificationStatus,
        "Record Status": l.status,
      };
    });
    if (kind === "csv") exportCSV("learner360-directory", rows);
    else void exportExcel("learner360-directory", rows);
    toast.success(`Exported ${rows.length} learners as ${kind.toUpperCase()}`);
  }

  const staff = useMemo(
    () => db.faculty.filter((f) => f.role === "Learner Success Coordinator" || f.role === "Program Manager"),
    [db.faculty],
  );

  const hasFilters = Object.keys(currentFilterMap()).length > 0;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Learner Directory"
        description={`${filtered.length} of ${db.learners.length} learner records · Click any learner to open their full 360° profile.`}
        actions={
          <>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm">
                  <Download className="h-3.5 w-3.5" /> Export
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => exportRows("csv")}>Export CSV ({filtered.length} rows)</DropdownMenuItem>
                <DropdownMenuItem onClick={() => exportRows("xlsx")}>Export Excel (.xlsx)</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
              <Upload className="h-3.5 w-3.5" /> Bulk CSV Import
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setEditingLearner(null);
                setFormOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" /> Add learner
            </Button>
          </>
        }
      />

      {/* Saved views bar */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-medium text-slate-500 mr-1 flex items-center gap-1">
          <Bookmark className="h-3.5 w-3.5" /> Views:
        </span>
        <button
          onClick={clearAllFilters}
          className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
            !hasFilters ? "border-blue-200 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          }`}
        >
          All learners ({db.learners.length})
        </button>
        {savedViews.map((v) => (
          <span
            key={v.id}
            className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white pl-2.5 pr-1.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <button onClick={() => applySavedView(v.filters)}>{v.name}</button>
            <button
              onClick={() => {
                deleteView(v.id);
                toast.success(`Removed view "${v.name}"`);
              }}
              className="rounded-full p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
              title="Delete view"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        {hasFilters && (
          <Button variant="ghost" size="xs" onClick={() => setSaveViewOpen(true)} className="text-blue-600">
            + Save current view
          </Button>
        )}
      </div>

      {/* Filters card */}
      <Card className="p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, ID, email, phone, city…"
              className="h-8 pl-8 text-xs"
            />
          </div>
          <ScopeFilters db={db} value={scope} onChange={setScope} compact />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select value={riskFilter} onValueChange={setRiskFilter}>
            <SelectTrigger className="h-8 w-[140px] text-xs">
              <SelectValue placeholder="Risk" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All risk levels</SelectItem>
              <SelectItem value="High">High risk</SelectItem>
              <SelectItem value="Medium">Medium risk</SelectItem>
              <SelectItem value="Low">Low risk</SelectItem>
              <SelectItem value="Not assessed">Not assessed</SelectItem>
            </SelectContent>
          </Select>

          <Select value={engagementFilter} onValueChange={setEngagementFilter}>
            <SelectTrigger className="h-8 w-[155px] text-xs">
              <SelectValue placeholder="Engagement" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All engagement</SelectItem>
              <SelectItem value="Active">Active</SelectItem>
              <SelectItem value="Low engagement">Low engagement</SelectItem>
              <SelectItem value="Inactive">Inactive</SelectItem>
              <SelectItem value="No activity">No activity</SelectItem>
            </SelectContent>
          </Select>

          <Select value={onboardingFilter} onValueChange={setOnboardingFilter}>
            <SelectTrigger className="h-8 w-[160px] text-xs">
              <SelectValue placeholder="Onboarding" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All onboarding</SelectItem>
              <SelectItem value="complete">Onboarding complete</SelectItem>
              <SelectItem value="incomplete">Onboarding incomplete</SelectItem>
            </SelectContent>
          </Select>

          <Select value={certFilter} onValueChange={setCertFilter}>
            <SelectTrigger className="h-8 w-[160px] text-xs">
              <SelectValue placeholder="Certification" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All certifications</SelectItem>
              <SelectItem value="Eligible">Eligible</SelectItem>
              <SelectItem value="Approved">Approved</SelectItem>
              <SelectItem value="Issued">Issued</SelectItem>
              <SelectItem value="In progress">In progress</SelectItem>
              <SelectItem value="Not eligible">Not eligible</SelectItem>
            </SelectContent>
          </Select>

          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-8 w-[140px] text-xs">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="Active">Active</SelectItem>
              <SelectItem value="Deferred">Deferred</SelectItem>
              <SelectItem value="Withdrawn">Withdrawn</SelectItem>
            </SelectContent>
          </Select>

          {hasFilters && (
            <Button variant="ghost" size="xs" onClick={clearAllFilters} className="text-slate-500">
              Clear filters
            </Button>
          )}
        </div>
      </Card>

      {/* Bulk action bar */}
      {selected.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs">
          <div className="font-medium text-blue-900">
            {selected.size} learner{selected.size > 1 ? "s" : ""} selected
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="outline" size="xs" onClick={() => setMessageIds([...selected])}>
              <Mail className="h-3.5 w-3.5" /> Message
            </Button>
            <Button
              variant="outline"
              size="xs"
              onClick={() => {
                setAssignOwnerId(staff[0]?.id ?? "");
                setAssignOpen(true);
              }}
            >
              <UserCheck className="h-3.5 w-3.5" /> Assign owner
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="xs">
                  Set status
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                {(["Active", "Deferred", "Withdrawn"] as const).map((st) => (
                  <DropdownMenuItem
                    key={st}
                    onClick={() => {
                      setLearnerStatus([...selected], st);
                      toast.success(`Updated ${selected.size} learners to ${st}`);
                      setSelected(new Set());
                    }}
                  >
                    Mark as {st}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="destructive" size="xs" onClick={() => setDeleteIds([...selected])}>
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </Button>
            <Button variant="ghost" size="xs" onClick={() => setSelected(new Set())}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Main directory table */}
      <Card className="overflow-hidden">
        {pageRows.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="No learners match your filters"
            description="Adjust search terms or reset filters to view learners."
            action={
              <Button variant="outline" size="sm" onClick={clearAllFilters}>
                Reset filters
              </Button>
            }
          />
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox
                      checked={allOnPageSelected}
                      onCheckedChange={(checked) => {
                        const next = new Set(selected);
                        for (const r of pageRows) {
                          if (checked) next.add(r.id);
                          else next.delete(r.id);
                        }
                        setSelected(next);
                      }}
                    />
                  </TableHead>
                  <TableHead className="cursor-pointer" onClick={() => toggleSort("id")}>
                    <span className="inline-flex items-center gap-1">
                      ID <ArrowUpDown className="h-3 w-3" />
                    </span>
                  </TableHead>
                  <TableHead className="cursor-pointer" onClick={() => toggleSort("name")}>
                    <span className="inline-flex items-center gap-1">
                      Learner <ArrowUpDown className="h-3 w-3" />
                    </span>
                  </TableHead>
                  <TableHead>University &amp; Program</TableHead>
                  <TableHead>Cohort</TableHead>
                  <TableHead className="cursor-pointer" onClick={() => toggleSort("enrolmentDate")}>
                    <span className="inline-flex items-center gap-1">
                      Enrolled <ArrowUpDown className="h-3 w-3" />
                    </span>
                  </TableHead>
                  <TableHead className="cursor-pointer" onClick={() => toggleSort("onboarding")}>
                    <span className="inline-flex items-center gap-1">
                      Onboarding <ArrowUpDown className="h-3 w-3" />
                    </span>
                  </TableHead>
                  <TableHead className="cursor-pointer" onClick={() => toggleSort("attendance")}>
                    <span className="inline-flex items-center gap-1">
                      Attendance <ArrowUpDown className="h-3 w-3" />
                    </span>
                  </TableHead>
                  <TableHead className="cursor-pointer" onClick={() => toggleSort("completion")}>
                    <span className="inline-flex items-center gap-1">
                      Assignments <ArrowUpDown className="h-3 w-3" />
                    </span>
                  </TableHead>
                  <TableHead className="cursor-pointer" onClick={() => toggleSort("risk")}>
                    <span className="inline-flex items-center gap-1">
                      Engagement / Risk <ArrowUpDown className="h-3 w-3" />
                    </span>
                  </TableHead>
                  <TableHead>Certification</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageRows.map((l) => {
                  const s = idx.stats.get(l.id)!;
                  const uni = idx.universityById.get(l.universityId);
                  const prog = idx.programById.get(l.programId);
                  const cohort = l.cohortId ? idx.cohortById.get(l.cohortId) : null;
                  return (
                    <TableRow key={l.id} data-state={selected.has(l.id) ? "selected" : undefined}>
                      <TableCell>
                        <Checkbox
                          checked={selected.has(l.id)}
                          onCheckedChange={(checked) => {
                            const next = new Set(selected);
                            if (checked) next.add(l.id);
                            else next.delete(l.id);
                            setSelected(next);
                          }}
                        />
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <Link to={`/learners/${l.id}`} className="font-mono text-xs font-semibold text-blue-600 hover:underline">
                          {l.id}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <Link to={`/learners/${l.id}`} className="font-medium text-slate-900 hover:text-blue-600 block">
                          {fullName(l)}
                        </Link>
                        <div className="text-[11px] text-slate-500">
                          {l.email} · {l.phone}
                        </div>
                      </TableCell>
                      <TableCell className="max-w-[200px]">
                        <div className="text-xs font-medium text-slate-800 truncate">{prog?.name}</div>
                        <div className="text-[11px] text-slate-500 truncate">{uni?.shortName} · {uni?.city}</div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-slate-700">
                        {cohort ? cohort.name : <span className="text-slate-400 italic">Unallocated</span>}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-slate-600 tabular-nums">{fmtDate(l.enrolmentDate)}</TableCell>
                      <TableCell className="min-w-[115px]">
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="font-medium text-slate-700 tabular-nums">{s.onboardingCompleted}/7</span>
                          <span className="text-slate-500 tabular-nums">{s.onboardingPct}%</span>
                        </div>
                        <Progress
                          value={s.onboardingPct}
                          indicatorClassName={s.onboardingComplete ? "bg-emerald-500" : "bg-blue-600"}
                        />
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums text-xs font-medium">
                        {s.attendancePct === null ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <span
                            className={
                              s.attendancePct < db.settings.risk.highAttendanceBelow
                                ? "text-red-600"
                                : s.attendancePct < db.settings.risk.mediumAttendanceBelow
                                  ? "text-amber-700"
                                  : "text-slate-800"
                            }
                          >
                            {pct(s.attendancePct)}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums text-xs">
                        {s.assignmentCompletionPct === null ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <span>
                            {pct(s.assignmentCompletionPct)}{" "}
                            <span className="text-slate-400">({s.assignmentsCompleted}/{s.assignmentsDue})</span>
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1">
                          <EngagementBadge status={s.engagementStatus} />
                          <RiskBadge risk={s.risk} />
                        </div>
                      </TableCell>
                      <TableCell>
                        <CertBadge status={s.certificationStatus} />
                      </TableCell>
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-7 w-7">
                              <MoreHorizontal className="h-4 w-4 text-slate-500" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => navigate(`/learners/${l.id}`)}>
                              <Eye className="h-3.5 w-3.5" /> Open profile
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => {
                                setEditingLearner(l);
                                setFormOpen(true);
                              }}
                            >
                              <Edit className="h-3.5 w-3.5" /> Edit learner
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => setMessageIds([l.id])}>
                              <Mail className="h-3.5 w-3.5" /> Prepare message
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => {
                                setTicketLearnerId(l.id);
                                setTicketOpen(true);
                              }}
                            >
                              <LifeBuoy className="h-3.5 w-3.5" /> Create ticket
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem destructive onClick={() => setDeleteIds([l.id])}>
                              <Trash2 className="h-3.5 w-3.5" /> Delete learner
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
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

      {/* Modals */}
      <LearnerFormModal open={formOpen} onOpenChange={setFormOpen} learner={editingLearner} />
      <CsvImportModal open={importOpen} onOpenChange={setImportOpen} />
      <ComposeMessageModal open={!!messageIds} onOpenChange={(o) => !o && setMessageIds(null)} learnerIds={messageIds ?? []} />
      <TicketFormModal open={ticketOpen} onOpenChange={setTicketOpen} defaultLearnerId={ticketLearnerId} />

      <ConfirmDialog
        open={!!deleteIds}
        onOpenChange={(o) => !o && setDeleteIds(null)}
        title={`Delete ${deleteIds?.length === 1 ? "learner" : `${deleteIds?.length ?? 0} learners`}?`}
        description="This permanently removes the learner record along with associated attendance, assignment submissions, tickets, and communication history."
        confirmLabel="Delete permanently"
        destructive
        onConfirm={() => {
          if (!deleteIds) return;
          deleteLearners(deleteIds);
          toast.success(`Deleted ${deleteIds.length} learner${deleteIds.length > 1 ? "s" : ""}`);
          setSelected(new Set());
          setDeleteIds(null);
        }}
      />

      <Dialog open={saveViewOpen} onOpenChange={setSaveViewOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Save filtered view</DialogTitle>
          </DialogHeader>
          <Input value={viewName} onChange={(e) => setViewName(e.target.value)} placeholder="e.g. NBU High Risk Cohort" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setSaveViewOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                const r = saveView("learners", viewName, currentFilterMap());
                if (!r.ok) return toast.error(r.error);
                toast.success(`Saved view "${viewName}"`);
                setViewName("");
                setSaveViewOpen(false);
              }}
            >
              Save view
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Assign follow-up owner ({selected.size} learners)</DialogTitle>
          </DialogHeader>
          <Select value={assignOwnerId} onValueChange={setAssignOwnerId}>
            <SelectTrigger>
              <SelectValue placeholder="Choose coordinator" />
            </SelectTrigger>
            <SelectContent>
              {staff.map((f) => (
                <SelectItem key={f.id} value={f.id}>
                  {f.name} ({f.role})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssignOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                const r = assignOwner([...selected], assignOwnerId);
                if (!r.ok) return toast.error(r.error);
                toast.success(`Assigned owner for ${r.value} learners`);
                setAssignOpen(false);
                setSelected(new Set());
              }}
            >
              Assign
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
