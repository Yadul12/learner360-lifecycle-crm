import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import {
  AlertOctagon,
  CheckCircle2,
  Clock,
  Download,
  Flame,
  LifeBuoy,
  MessageSquarePlus,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { TICKET_CATEGORIES, TICKET_PRIORITIES, TICKET_STATUSES, type TicketStatus } from "@/types";
import { useData } from "@/store/derived";
import {
  addTicketComment,
  assignTicket,
  changeTicketStatus,
  deleteTicket,
  escalateTicket,
  resolveTicket,
} from "@/store/actions";
import { isTicketOpen, isTicketOverdue } from "@/lib/derive";
import { exportCSV } from "@/lib/export";
import { fmtDate, fmtDateTime, fmtRelative, fullName, num } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog, EmptyState, KpiCard, PageHeader, Pagination } from "@/components/shared/common";
import { PriorityBadge, TicketStatusBadge } from "@/components/shared/status-badges";
import { TicketFormModal } from "@/components/modals/TicketFormModal";

const PAGE_SIZE = 20;

export function TicketsPage() {
  const { db, idx } = useData();
  const [params, setParams] = useSearchParams();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("open_all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [ownerFilter, setOwnerFilter] = useState("all");
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [activeTicketId, setActiveTicketId] = useState<string | null>(params.get("open"));
  const [resolutionText, setResolutionText] = useState("");
  const [commentText, setCommentText] = useState("");
  const [escalateOpen, setEscalateOpen] = useState(false);
  const [escalateNote, setEscalateNote] = useState("");
  const [escalateOwner, setEscalateOwner] = useState("none");
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  useEffect(() => {
    const openId = params.get("open");
    if (openId) setActiveTicketId(openId);
  }, [params]);

  const supportStaff = useMemo(
    () => db.faculty.filter((f) => f.role === "Support Officer" || f.role === "Learner Success Coordinator" || f.role === "Program Manager"),
    [db.faculty],
  );
  const managers = useMemo(() => db.faculty.filter((f) => f.role === "Program Manager"), [db.faculty]);

  const kpis = useMemo(() => {
    const open = db.tickets.filter(isTicketOpen);
    const overdue = open.filter((t) => isTicketOverdue(t, idx.now));
    const escalated = open.filter((t) => t.status === "Escalated");
    const resolved = db.tickets.filter((t) => t.status === "Resolved" || t.status === "Closed");
    return { open: open.length, overdue: overdue.length, escalated: escalated.length, resolved: resolved.length };
  }, [db.tickets, idx.now]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.tickets.filter((t) => {
      if (statusFilter === "open_all" && !isTicketOpen(t)) return false;
      if (statusFilter === "overdue" && !isTicketOverdue(t, idx.now)) return false;
      if (statusFilter !== "all" && statusFilter !== "open_all" && statusFilter !== "overdue" && t.status !== statusFilter) return false;
      if (categoryFilter !== "all" && t.category !== categoryFilter) return false;
      if (priorityFilter !== "all" && t.priority !== priorityFilter) return false;
      if (ownerFilter !== "all" && (t.ownerId ?? "none") !== ownerFilter) return false;
      if (q) {
        const l = idx.learnerById.get(t.learnerId);
        const hay = `${t.id} ${t.subject} ${t.category} ${t.description} ${l ? fullName(l) : ""} ${t.learnerId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [db.tickets, statusFilter, categoryFilter, priorityFilter, ownerFilter, search, idx]);

  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const activeTicket = activeTicketId ? db.tickets.find((t) => t.id === activeTicketId) ?? null : null;
  const activeLearner = activeTicket ? idx.learnerById.get(activeTicket.learnerId) : null;

  function closeDetail() {
    setActiveTicketId(null);
    setResolutionText("");
    setCommentText("");
    if (params.has("open")) {
      params.delete("open");
      setParams(params, { replace: true });
    }
  }

  function handleExport() {
    exportCSV(
      "learner360-support-tickets",
      filtered.map((t) => ({
        "Ticket ID": t.id,
        Learner: idx.learnerById.get(t.learnerId) ? fullName(idx.learnerById.get(t.learnerId)!) : t.learnerId,
        Category: t.category,
        Subject: t.subject,
        Priority: t.priority,
        Owner: t.ownerId ? idx.facultyById.get(t.ownerId)?.name ?? "" : "Unassigned",
        Status: t.status,
        Created: fmtDate(t.createdAt),
        Deadline: fmtDate(t.dueAt),
        Overdue: isTicketOverdue(t, idx.now) ? "Yes" : "No",
        "Resolution Notes": t.resolutionNotes,
      })),
    );
    toast.success(`Exported ${filtered.length} support tickets`);
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Support Ticket Management"
        description="Track learner issues, SLA deadlines, escalations, ownership, and full resolution history."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={handleExport}>
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> Create ticket
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <KpiCard label="Open tickets" value={num(kpis.open)} sub="Open, in progress & escalated" icon={<LifeBuoy className="h-4 w-4" />} tone="blue" />
        <KpiCard label="Overdue SLA" value={num(kpis.overdue)} sub="Past resolution deadline" icon={<Clock className="h-4 w-4" />} tone={kpis.overdue > 0 ? "red" : "green"} />
        <KpiCard label="Escalated" value={num(kpis.escalated)} sub="Requires senior intervention" icon={<Flame className="h-4 w-4" />} tone={kpis.escalated > 0 ? "amber" : "default"} />
        <KpiCard label="Resolved / closed" value={num(kpis.resolved)} sub={`Of ${db.tickets.length} total tickets`} icon={<CheckCircle2 className="h-4 w-4" />} tone="green" />
      </div>

      {/* Overdue alert strip */}
      {kpis.overdue > 0 && statusFilter !== "overdue" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-900">
          <div className="flex items-center gap-2">
            <AlertOctagon className="h-4 w-4 text-red-600 shrink-0" />
            <span>
              <strong>{kpis.overdue} open ticket{kpis.overdue > 1 ? "s" : ""}</strong> {kpis.overdue > 1 ? "have" : "has"} breached the SLA resolution deadline.
            </span>
          </div>
          <Button variant="outline" size="xs" className="border-red-300 bg-white text-red-700 hover:bg-red-50" onClick={() => { setStatusFilter("overdue"); setPage(1); }}>
            View overdue tickets
          </Button>
        </div>
      )}

      {/* Filters */}
      <Card className="p-3 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search ticket ID, learner, subject…" className="h-8 pl-8 text-xs" />
        </div>

        <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
          <SelectTrigger className="h-8 w-44 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="open_all">All open ({kpis.open})</SelectItem>
            <SelectItem value="overdue">Overdue SLA ({kpis.overdue})</SelectItem>
            <SelectItem value="all">All statuses ({db.tickets.length})</SelectItem>
            {TICKET_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={categoryFilter} onValueChange={(v) => { setCategoryFilter(v); setPage(1); }}>
          <SelectTrigger className="h-8 w-44 text-xs">
            <SelectValue placeholder="All categories" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {TICKET_CATEGORIES.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={priorityFilter} onValueChange={(v) => { setPriorityFilter(v); setPage(1); }}>
          <SelectTrigger className="h-8 w-36 text-xs">
            <SelectValue placeholder="Priority" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All priorities</SelectItem>
            {TICKET_PRIORITIES.map((p) => (
              <SelectItem key={p} value={p}>
                {p}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={ownerFilter} onValueChange={(v) => { setOwnerFilter(v); setPage(1); }}>
          <SelectTrigger className="h-8 w-44 text-xs">
            <SelectValue placeholder="All owners" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All owners</SelectItem>
            {supportStaff.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Card>

      {/* Tickets table */}
      <Card className="overflow-hidden">
        {pageRows.length === 0 ? (
          <EmptyState icon={<LifeBuoy className="h-5 w-5" />} title="No tickets match your filters" />
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ticket ID</TableHead>
                  <TableHead>Learner</TableHead>
                  <TableHead>Category &amp; Subject</TableHead>
                  <TableHead>Priority</TableHead>
                  <TableHead>Assigned Owner</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead>Deadline</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageRows.map((t) => {
                  const learner = idx.learnerById.get(t.learnerId);
                  const owner = t.ownerId ? idx.facultyById.get(t.ownerId) : null;
                  const overdue = isTicketOverdue(t, idx.now);
                  return (
                    <TableRow key={t.id} className="cursor-pointer" onClick={() => setActiveTicketId(t.id)}>
                      <TableCell className="font-mono text-xs font-semibold text-blue-600 whitespace-nowrap">{t.id}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        <div className="font-medium text-slate-900 text-xs">{learner ? fullName(learner) : t.learnerId}</div>
                        <div className="text-[11px] text-slate-500">{t.learnerId}</div>
                      </TableCell>
                      <TableCell className="max-w-xs">
                        <div className="font-medium text-slate-800 truncate">{t.subject}</div>
                        <div className="text-xs text-slate-500">{t.category}</div>
                      </TableCell>
                      <TableCell>
                        <PriorityBadge priority={t.priority} />
                      </TableCell>
                      <TableCell className="text-xs text-slate-700 whitespace-nowrap">{owner?.name ?? <span className="text-slate-400">Unassigned</span>}</TableCell>
                      <TableCell className="text-xs text-slate-500 whitespace-nowrap">{fmtDate(t.createdAt)}</TableCell>
                      <TableCell className="text-xs whitespace-nowrap">
                        <span className={overdue ? "font-semibold text-red-600" : "text-slate-600"}>{fmtDate(t.dueAt)}</span>
                        {overdue && <Badge variant="danger" className="ml-1.5 text-[10px]">Overdue</Badge>}
                      </TableCell>
                      <TableCell>
                        <TicketStatusBadge status={t.status} />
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

      {/* Ticket detail & resolution dialog */}
      <Dialog open={!!activeTicket} onOpenChange={(o) => !o && closeDetail()}>
        <DialogContent className="max-w-2xl">
          {activeTicket && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-blue-600">{activeTicket.id}</span>
                  <TicketStatusBadge status={activeTicket.status} />
                  <PriorityBadge priority={activeTicket.priority} />
                  <Badge variant="outline">{activeTicket.category}</Badge>
                  {isTicketOverdue(activeTicket, idx.now) && <Badge variant="danger">SLA Overdue</Badge>}
                </div>
                <DialogTitle className="mt-1">{activeTicket.subject}</DialogTitle>
                <DialogDescription>
                  Raised for{" "}
                  {activeLearner ? (
                    <Link to={`/learners/${activeLearner.id}`} onClick={closeDetail} className="font-medium text-blue-600 hover:underline">
                      {fullName(activeLearner)} ({activeLearner.id})
                    </Link>
                  ) : (
                    activeTicket.learnerId
                  )}{" "}
                  · Created {fmtDateTime(activeTicket.createdAt)} · Due {fmtDateTime(activeTicket.dueAt)}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 leading-relaxed">
                  {activeTicket.description}
                </div>

                {/* Controls row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label>Assigned owner</Label>
                    <Select
                      value={activeTicket.ownerId ?? "none"}
                      onValueChange={(v) => {
                        assignTicket(activeTicket.id, v === "none" ? null : v);
                        toast.success("Ticket owner updated");
                      }}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Unassigned</SelectItem>
                        {supportStaff.map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {s.name} ({s.role})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label>Status</Label>
                    <Select
                      value={activeTicket.status}
                      onValueChange={(v) => {
                        const r = changeTicketStatus(activeTicket.id, v as TicketStatus, resolutionText || activeTicket.resolutionNotes);
                        if (!r.ok) return toast.error(r.error);
                        toast.success(`Ticket status changed to ${v}`);
                      }}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {TICKET_STATUSES.map((s) => (
                          <SelectItem key={s} value={s}>
                            {s}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Resolution section */}
                {isTicketOpen(activeTicket) ? (
                  <div className="rounded-md border border-slate-200 p-3 space-y-2">
                    <Label>Resolution notes (required to resolve)</Label>
                    <Textarea
                      value={resolutionText}
                      onChange={(e) => setResolutionText(e.target.value)}
                      rows={2}
                      placeholder="Describe how the issue was resolved for the learner…"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        className="text-amber-700 border-amber-300 hover:bg-amber-50"
                        onClick={() => {
                          setEscalateOwner(managers[0]?.id ?? "none");
                          setEscalateNote("");
                          setEscalateOpen(true);
                        }}
                      >
                        <Flame className="h-3.5 w-3.5" /> Escalate ticket
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        onClick={() => {
                          const r = resolveTicket(activeTicket.id, resolutionText);
                          if (!r.ok) return toast.error(r.error);
                          toast.success(`${activeTicket.id} marked as Resolved`);
                          setResolutionText("");
                        }}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Mark resolved
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-md border border-emerald-200 bg-emerald-50/70 p-3 text-xs space-y-1">
                    <div className="font-semibold text-emerald-800">Resolution ({fmtDateTime(activeTicket.resolvedAt)})</div>
                    <p className="text-emerald-900">{activeTicket.resolutionNotes || "Resolved"}</p>
                  </div>
                )}

                {/* Add internal comment */}
                <div className="flex items-center gap-2">
                  <Input
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Add internal progress update or comment…"
                    className="h-8 text-xs"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => {
                      const r = addTicketComment(activeTicket.id, commentText);
                      if (!r.ok) return toast.error(r.error);
                      setCommentText("");
                      toast.success("Comment added");
                    }}
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" /> Add
                  </Button>
                </div>

                {/* Audit history */}
                <div>
                  <div className="text-xs font-semibold text-slate-700 mb-2">Ticket history ({activeTicket.history.length})</div>
                  <div className="max-h-48 overflow-y-auto space-y-2 border-l-2 border-slate-200 pl-3">
                    {[...activeTicket.history].reverse().map((h, i) => (
                      <div key={i} className="text-xs">
                        <div className="font-medium text-slate-800">{h.action}</div>
                        {h.note && <div className="text-slate-600">{h.note}</div>}
                        <div className="text-[11px] text-slate-400">
                          {h.by} · {fmtDateTime(h.date)} ({fmtRelative(h.date)})
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <DialogFooter className="sm:justify-between">
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  className="text-red-600 hover:bg-red-50"
                  onClick={() => setDeleteConfirmId(activeTicket.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete ticket
                </Button>
                <Button variant="outline" size="sm" onClick={closeDetail}>
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Escalation dialog */}
      <Dialog open={escalateOpen} onOpenChange={setEscalateOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Escalate {activeTicket?.id}</DialogTitle>
            <DialogDescription>Escalation raises ticket priority and logs a level bump in ticket history.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Reassign to manager</Label>
              <Select value={escalateOwner} onValueChange={setEscalateOwner}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Keep current owner</SelectItem>
                  {managers.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.name} (Program Manager)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Escalation reason</Label>
              <Textarea value={escalateNote} onChange={(e) => setEscalateNote(e.target.value)} rows={2} placeholder="Why does this require escalation?" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEscalateOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (!activeTicket) return;
                escalateTicket(activeTicket.id, escalateNote, escalateOwner === "none" ? null : escalateOwner);
                toast.success(`${activeTicket.id} escalated`);
                setEscalateOpen(false);
              }}
            >
              Confirm escalation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <TicketFormModal open={createOpen} onOpenChange={setCreateOpen} onCreated={(id) => setActiveTicketId(id)} />
      <ConfirmDialog
        open={!!deleteConfirmId}
        onOpenChange={(o) => !o && setDeleteConfirmId(null)}
        title={`Delete ticket ${deleteConfirmId}?`}
        description="This permanently removes the ticket and its history."
        confirmLabel="Delete"
        destructive
        onConfirm={() => {
          if (!deleteConfirmId) return;
          deleteTicket(deleteConfirmId);
          toast.success(`Deleted ${deleteConfirmId}`);
          setDeleteConfirmId(null);
          closeDetail();
        }}
      />
    </div>
  );
}
