import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { CalendarCheck, CheckCircle2, Plus, Search, Users } from "lucide-react";
import type { AttendanceStatus } from "@/types";
import { useData } from "@/store/derived";
import { createSession, markAttendance } from "@/store/actions";
import { average, fmtDate, fullName, pct } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, KpiCard, PageHeader, Pagination } from "@/components/shared/common";
import { AttendanceBadge, RiskBadge } from "@/components/shared/status-badges";

const STATUSES: AttendanceStatus[] = ["Present", "Late", "Absent", "Excused"];

export function AttendancePage() {
  const { db, idx } = useData();
  const [cohortId, setCohortId] = useState(db.cohorts[0]?.id ?? "");
  const [sessionId, setSessionId] = useState("");
  const [search, setSearch] = useState("");
  const [summaryPage, setSummaryPage] = useState(1);
  const [newSessionOpen, setNewSessionOpen] = useState(false);
  const [sTitle, setSTitle] = useState("");
  const [sDate, setSDate] = useState(new Date().toISOString().slice(0, 10));
  const [sFaculty, setSFaculty] = useState("");

  const cohortSessions = useMemo(() => idx.sessionsByCohort.get(cohortId) ?? [], [idx.sessionsByCohort, cohortId]);

  useEffect(() => {
    if (!cohortSessions.some((s) => s.id === sessionId)) {
      const past = [...cohortSessions].filter((s) => new Date(s.date) <= idx.now);
      setSessionId(past[past.length - 1]?.id ?? cohortSessions[0]?.id ?? "");
    }
  }, [cohortSessions, sessionId, idx.now]);

  const cohortLearners = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.learners
      .filter((l) => l.cohortId === cohortId && l.status === "Active")
      .filter((l) => !q || `${l.id} ${l.firstName} ${l.lastName}`.toLowerCase().includes(q))
      .sort((a, b) => fullName(a).localeCompare(fullName(b)));
  }, [db.learners, cohortId, search]);

  const sessionMap = useMemo(
    () => new Map((idx.attendanceBySession.get(sessionId) ?? []).map((a) => [a.learnerId, a.status])),
    [idx.attendanceBySession, sessionId],
  );

  const sessionStats = useMemo(() => {
    let present = 0;
    let late = 0;
    let absent = 0;
    let excused = 0;
    for (const l of cohortLearners) {
      const st = sessionMap.get(l.id);
      if (st === "Present") present++;
      else if (st === "Late") late++;
      else if (st === "Absent") absent++;
      else if (st === "Excused") excused++;
    }
    const countable = present + late + absent;
    const rate = countable > 0 ? Math.round(((present + late) / countable) * 100) : null;
    const allAtts = cohortLearners.map((l) => idx.stats.get(l.id)!.attendancePct).filter((x): x is number => x !== null);
    const below60 = allAtts.filter((a) => a < db.settings.risk.highAttendanceBelow).length;
    return { present, late, absent, excused, rate, cohortAvg: average(allAtts), below60 };
  }, [cohortLearners, sessionMap, idx.stats, db.settings.risk.highAttendanceBelow]);

  const facultyList = useMemo(() => db.faculty.filter((f) => f.role === "Faculty" || f.role === "Program Manager"), [db.faculty]);

  function setStatus(learnerId: string, status: AttendanceStatus) {
    const r = markAttendance(sessionId, [{ learnerId, status }]);
    if (!r.ok) return toast.error(r.error);
  }

  function markAll(status: AttendanceStatus) {
    if (!sessionId || !cohortLearners.length) return;
    const r = markAttendance(
      sessionId,
      cohortLearners.map((l) => ({ learnerId: l.id, status })),
    );
    if (!r.ok) return toast.error(r.error);
    toast.success(`Marked ${cohortLearners.length} learners as ${status}`);
  }

  function handleCreateSession(e: React.FormEvent) {
    e.preventDefault();
    const r = createSession({
      cohortId,
      title: sTitle,
      date: new Date(sDate).toISOString(),
      facultyId: sFaculty || facultyList[0]?.id || "F-007",
    });
    if (!r.ok) return toast.error(r.error);
    setSessionId(r.value.id);
    setSTitle("");
    setNewSessionOpen(false);
    toast.success(`Created ${r.value.title}`);
  }

  const activeSession = idx.sessionById.get(sessionId);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Attendance Management"
        description="Record session-wise attendance. Updates immediately recalculate learner profiles, risk status, and dashboard metrics."
        actions={
          <Button
            size="sm"
            onClick={() => {
              setSFaculty(facultyList[0]?.id ?? "");
              setNewSessionOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" /> Add session
          </Button>
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <KpiCard label="Active learners in cohort" value={cohortLearners.length} icon={<Users className="h-4 w-4" />} tone="blue" />
        <KpiCard
          label="Selected session rate"
          value={pct(sessionStats.rate)}
          sub={`${sessionStats.present} present · ${sessionStats.late} late · ${sessionStats.absent} absent`}
          icon={<CalendarCheck className="h-4 w-4" />}
          tone="green"
        />
        <KpiCard label="Cohort cumulative avg" value={pct(sessionStats.cohortAvg, 1)} sub="Across all marked sessions" icon={<CheckCircle2 className="h-4 w-4" />} tone="blue" />
        <KpiCard
          label={`Below ${db.settings.risk.highAttendanceBelow}% attendance`}
          value={sessionStats.below60}
          sub="Flagged by high-risk attendance rule"
          icon={<Users className="h-4 w-4" />}
          tone={sessionStats.below60 > 0 ? "red" : "green"}
        />
      </div>

      {/* Selector bar */}
      <Card className="p-3 flex flex-wrap items-center gap-2.5">
        <Select value={cohortId} onValueChange={(v) => { setCohortId(v); setSummaryPage(1); }}>
          <SelectTrigger className="h-8 w-56 text-xs">
            <SelectValue placeholder="Choose cohort" />
          </SelectTrigger>
          <SelectContent>
            {db.cohorts.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={sessionId} onValueChange={setSessionId}>
          <SelectTrigger className="h-8 w-72 text-xs">
            <SelectValue placeholder="Choose session" />
          </SelectTrigger>
          <SelectContent>
            {cohortSessions.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.title} ({fmtDate(s.date)})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="relative flex-1 min-w-[180px] max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter learners…" className="h-8 pl-8 text-xs" />
        </div>

        <div className="ml-auto flex items-center gap-1.5">
          <Button variant="outline" size="xs" onClick={() => markAll("Present")}>
            Mark all Present
          </Button>
          <Button variant="outline" size="xs" onClick={() => markAll("Absent")}>
            Mark all Absent
          </Button>
        </div>
      </Card>

      <Tabs defaultValue="rollcall">
        <TabsList>
          <TabsTrigger value="rollcall">Session Roll Call ({activeSession ? fmtDate(activeSession.date) : "—"})</TabsTrigger>
          <TabsTrigger value="summary">Learner Cumulative Summary ({cohortLearners.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="rollcall">
          <Card className="overflow-hidden">
            {cohortLearners.length === 0 ? (
              <EmptyState title="No active learners in this cohort" />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Learner</TableHead>
                    <TableHead>Cumulative</TableHead>
                    <TableHead>Current Status</TableHead>
                    <TableHead>Mark Attendance</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {cohortLearners.map((l) => {
                    const current = sessionMap.get(l.id);
                    const s = idx.stats.get(l.id)!;
                    return (
                      <TableRow key={l.id}>
                        <TableCell>
                          <Link to={`/learners/${l.id}`} className="font-medium text-slate-900 hover:text-blue-600">
                            {fullName(l)}
                          </Link>
                          <span className="ml-2 font-mono text-[11px] text-slate-400">{l.id}</span>
                        </TableCell>
                        <TableCell className="tabular-nums text-xs">
                          <span className="font-medium">{pct(s.attendancePct)}</span>{" "}
                          <span className="text-slate-400">
                            ({s.sessionsAttended}/{s.sessionsRecorded})
                          </span>
                        </TableCell>
                        <TableCell>
                          {current ? <AttendanceBadge status={current} /> : <span className="text-xs text-slate-400">Unmarked</span>}
                        </TableCell>
                        <TableCell>
                          <div className="inline-flex rounded-md border border-slate-200 overflow-hidden bg-white">
                            {STATUSES.map((st) => {
                              const active = current === st;
                              const activeColors: Record<AttendanceStatus, string> = {
                                Present: "bg-emerald-600 text-white",
                                Late: "bg-amber-500 text-white",
                                Absent: "bg-red-600 text-white",
                                Excused: "bg-slate-600 text-white",
                              };
                              return (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() => setStatus(l.id, st)}
                                  className={`px-2.5 py-1 text-xs font-medium transition-colors border-r last:border-r-0 border-slate-200 ${
                                    active ? activeColors[st] : "text-slate-600 hover:bg-slate-50"
                                  }`}
                                >
                                  {st}
                                </button>
                              );
                            })}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="summary">
          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Learner</TableHead>
                  <TableHead>Sessions Attended</TableHead>
                  <TableHead>Attendance %</TableHead>
                  <TableHead>Risk Level</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cohortLearners.slice((summaryPage - 1) * 20, summaryPage * 20).map((l) => {
                  const s = idx.stats.get(l.id)!;
                  return (
                    <TableRow key={l.id}>
                      <TableCell>
                        <Link to={`/learners/${l.id}`} className="font-medium text-slate-900 hover:text-blue-600">
                          {fullName(l)}
                        </Link>
                        <span className="ml-2 font-mono text-[11px] text-slate-400">{l.id}</span>
                      </TableCell>
                      <TableCell className="tabular-nums text-xs">
                        {s.sessionsAttended} / {s.sessionsRecorded}
                      </TableCell>
                      <TableCell className="tabular-nums font-medium">{pct(s.attendancePct)}</TableCell>
                      <TableCell>
                        <RiskBadge risk={s.risk} />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <Pagination page={summaryPage} pageSize={20} total={cohortLearners.length} onPageChange={setSummaryPage} />
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={newSessionOpen} onOpenChange={setNewSessionOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Schedule / add class session</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateSession} className="space-y-3">
            <div className="space-y-1">
              <Label>Session title *</Label>
              <Input value={sTitle} onChange={(e) => setSTitle(e.target.value)} placeholder="e.g. Session 13: Capstone Q&A" />
            </div>
            <div className="space-y-1">
              <Label>Date *</Label>
              <Input type="date" value={sDate} onChange={(e) => setSDate(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Faculty</Label>
              <Select value={sFaculty} onValueChange={setSFaculty}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose faculty" />
                </SelectTrigger>
                <SelectContent>
                  {facultyList.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.name} ({f.department})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setNewSessionOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Create session</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
