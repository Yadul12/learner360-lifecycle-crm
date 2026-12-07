import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Award, BookOpen, CheckCircle2, FileWarning, Plus, Search } from "lucide-react";
import type { AssessmentType } from "@/types";
import { useData } from "@/store/derived";
import { createAssignment, saveSubmission } from "@/store/actions";
import { effectiveSubmissionStatus } from "@/lib/derive";
import { average, fmtDate, fullName, pct } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, KpiCard, PageHeader, Pagination } from "@/components/shared/common";
import { CertBadge, RiskBadge, SubmissionBadge } from "@/components/shared/status-badges";

export function AcademicsPage() {
  const { db, idx } = useData();
  const [cohortId, setCohortId] = useState(db.cohorts[0]?.id ?? "");
  const [assignmentId, setAssignmentId] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  // Create assignment modal
  const [createOpen, setCreateOpen] = useState(false);
  const [aTitle, setATitle] = useState("");
  const [aType, setAType] = useState<AssessmentType>("Assignment");
  const [aDue, setADue] = useState(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));

  // Grade modal
  const [gradeItem, setGradeItem] = useState<{
    learnerId: string;
    learnerName: string;
    status: "Pending" | "Submitted" | "Graded" | "Missing";
    score: string;
    feedback: string;
  } | null>(null);

  const cohortAssignments = useMemo(() => idx.assignmentsByCohort.get(cohortId) ?? [], [idx.assignmentsByCohort, cohortId]);

  useEffect(() => {
    if (!cohortAssignments.some((a) => a.id === assignmentId)) {
      setAssignmentId(cohortAssignments[0]?.id ?? "");
    }
  }, [cohortAssignments, assignmentId]);

  const cohortLearners = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.learners
      .filter((l) => l.cohortId === cohortId && l.status === "Active")
      .filter((l) => !q || `${l.id} ${l.firstName} ${l.lastName}`.toLowerCase().includes(q))
      .sort((a, b) => fullName(a).localeCompare(fullName(b)));
  }, [db.learners, cohortId, search]);

  const activeDef = idx.assignmentById.get(assignmentId);

  const subByLearner = useMemo(() => {
    const map = new Map<string, (typeof db.submissions)[number]>();
    for (const s of db.submissions) if (s.assignmentId === assignmentId) map.set(s.learnerId, s);
    return map;
  }, [db.submissions, assignmentId]);

  const kpis = useMemo(() => {
    let graded = 0;
    let submitted = 0;
    let missing = 0;
    const scores: number[] = [];
    for (const l of cohortLearners) {
      const rec = subByLearner.get(l.id);
      const eff = rec ? effectiveSubmissionStatus(rec, activeDef, idx.now) : activeDef && new Date(activeDef.dueDate) < idx.now ? "Missing" : "Pending";
      if (eff === "Graded") {
        graded++;
        if (rec?.score !== null && rec?.score !== undefined) scores.push(rec.score);
      } else if (eff === "Submitted") submitted++;
      else if (eff === "Missing" || eff === "Overdue") missing++;
    }
    return { graded, submitted, missing, avg: average(scores) };
  }, [cohortLearners, subByLearner, activeDef, idx.now]);

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const r = createAssignment({ cohortId, title: aTitle, type: aType, dueDate: new Date(aDue).toISOString(), maxScore: 100 });
    if (!r.ok) return toast.error(r.error);
    setAssignmentId(r.value.id);
    setATitle("");
    setCreateOpen(false);
    toast.success(`Created "${r.value.title}" for cohort`);
  }

  function handleSaveGrade(e: React.FormEvent) {
    e.preventDefault();
    if (!gradeItem || !assignmentId) return;
    const score = gradeItem.status === "Graded" ? Number(gradeItem.score) : null;
    const r = saveSubmission(gradeItem.learnerId, assignmentId, {
      status: gradeItem.status,
      score,
      feedback: gradeItem.feedback,
    });
    if (!r.ok) return toast.error(r.error);
    toast.success(`Updated ${gradeItem.learnerName} — metrics recalculated`);
    setGradeItem(null);
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Academic Performance & Assessments"
        description="Track assignment submissions, grade assessments, and monitor academic progress across cohorts."
        actions={
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> New assignment / exam
          </Button>
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <KpiCard label="Submitted & graded" value={kpis.graded + kpis.submitted} sub={`${kpis.graded} graded · ${kpis.submitted} awaiting grade`} icon={<CheckCircle2 className="h-4 w-4" />} tone="green" />
        <KpiCard label="Missing / overdue" value={kpis.missing} sub="Past due date without submission" icon={<FileWarning className="h-4 w-4" />} tone={kpis.missing > 0 ? "red" : "green"} />
        <KpiCard label="Average assessment score" value={pct(kpis.avg, 1)} sub="Graded submissions for selection" icon={<Award className="h-4 w-4" />} tone="blue" />
        <KpiCard label="Cohort assessments" value={cohortAssignments.length} sub={activeDef ? `Due ${fmtDate(activeDef.dueDate)}` : "—"} icon={<BookOpen className="h-4 w-4" />} tone="default" />
      </div>

      <Card className="p-3 flex flex-wrap items-center gap-2.5">
        <Select value={cohortId} onValueChange={(v) => { setCohortId(v); setPage(1); }}>
          <SelectTrigger className="h-8 w-56 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {db.cohorts.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={assignmentId} onValueChange={setAssignmentId}>
          <SelectTrigger className="h-8 w-72 text-xs">
            <SelectValue placeholder="Choose assessment" />
          </SelectTrigger>
          <SelectContent>
            {cohortAssignments.map((a) => (
              <SelectItem key={a.id} value={a.id}>
                [{a.type}] {a.title} (Due {fmtDate(a.dueDate)})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="relative flex-1 min-w-[180px] max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search learner…" className="h-8 pl-8 text-xs" />
        </div>
      </Card>

      <Tabs defaultValue="grading">
        <TabsList>
          <TabsTrigger value="grading">Submissions &amp; Grading</TabsTrigger>
          <TabsTrigger value="standing">Learner Academic Standing</TabsTrigger>
        </TabsList>

        <TabsContent value="grading">
          <Card className="overflow-hidden">
            {cohortLearners.length === 0 ? (
              <EmptyState title="No active learners in this cohort" />
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Learner</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Submitted</TableHead>
                      <TableHead>Score</TableHead>
                      <TableHead>Feedback</TableHead>
                      <TableHead className="w-36">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {cohortLearners.slice((page - 1) * 20, page * 20).map((l) => {
                      const rec = subByLearner.get(l.id);
                      const eff = rec
                        ? effectiveSubmissionStatus(rec, activeDef, idx.now)
                        : activeDef && new Date(activeDef.dueDate) < idx.now
                          ? "Missing"
                          : "Pending";
                      return (
                        <TableRow key={l.id}>
                          <TableCell>
                            <Link to={`/learners/${l.id}`} className="font-medium text-slate-900 hover:text-blue-600">
                              {fullName(l)}
                            </Link>
                            <span className="ml-2 font-mono text-[11px] text-slate-400">{l.id}</span>
                          </TableCell>
                          <TableCell>
                            <SubmissionBadge status={eff} />
                          </TableCell>
                          <TableCell className="text-xs text-slate-600">{fmtDate(rec?.submittedAt)}</TableCell>
                          <TableCell className="tabular-nums font-medium">
                            {rec?.score !== null && rec?.score !== undefined ? `${rec.score}%` : "—"}
                          </TableCell>
                          <TableCell className="text-xs text-slate-500 max-w-xs truncate">{rec?.feedback || "—"}</TableCell>
                          <TableCell>
                            <Button
                              variant="outline"
                              size="xs"
                              onClick={() =>
                                setGradeItem({
                                  learnerId: l.id,
                                  learnerName: fullName(l),
                                  status: rec?.status ?? "Graded",
                                  score: rec?.score !== null && rec?.score !== undefined ? String(rec.score) : "75",
                                  feedback: rec?.feedback ?? "",
                                })
                              }
                            >
                              Grade / update
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
                <Pagination page={page} pageSize={20} total={cohortLearners.length} onPageChange={setPage} />
              </>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="standing">
          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Learner</TableHead>
                  <TableHead>Completion</TableHead>
                  <TableHead>Missing / Overdue</TableHead>
                  <TableHead>Average Score</TableHead>
                  <TableHead>Risk</TableHead>
                  <TableHead>Certification</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cohortLearners.slice((page - 1) * 20, page * 20).map((l) => {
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
                        {pct(s.assignmentCompletionPct)} ({s.assignmentsCompleted}/{s.assignmentsDue})
                      </TableCell>
                      <TableCell className="text-xs">
                        {s.missingCount > 0 && <Badge variant="danger" className="mr-1">{s.missingCount} missing</Badge>}
                        {s.overdueCount > 0 && <Badge variant="warning">{s.overdueCount} overdue</Badge>}
                        {s.missingCount === 0 && s.overdueCount === 0 && <span className="text-slate-400">None</span>}
                      </TableCell>
                      <TableCell className="tabular-nums font-medium">{pct(s.averageScore, 1)}</TableCell>
                      <TableCell>
                        <RiskBadge risk={s.risk} />
                      </TableCell>
                      <TableCell>
                        <CertBadge status={s.certificationStatus} />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <Pagination page={page} pageSize={20} total={cohortLearners.length} onPageChange={setPage} />
          </Card>
        </TabsContent>
      </Tabs>

      {/* New assignment dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Create assignment or assessment</DialogTitle>
            <DialogDescription>Automatically creates pending tracking records for all active learners in the cohort.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="space-y-1">
              <Label>Title *</Label>
              <Input value={aTitle} onChange={(e) => setATitle(e.target.value)} placeholder="e.g. Module 4 Case Study" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Type</Label>
                <Select value={aType} onValueChange={(v) => setAType(v as AssessmentType)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Assignment">Assignment</SelectItem>
                    <SelectItem value="Quiz">Quiz</SelectItem>
                    <SelectItem value="Exam">Exam</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Due date</Label>
                <Input type="date" value={aDue} onChange={(e) => setADue(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Create assessment</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Grade dialog */}
      <Dialog open={!!gradeItem} onOpenChange={(o) => !o && setGradeItem(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{activeDef?.title}</DialogTitle>
            <DialogDescription>{gradeItem?.learnerName}</DialogDescription>
          </DialogHeader>
          {gradeItem && (
            <form onSubmit={handleSaveGrade} className="space-y-3">
              <div className="space-y-1">
                <Label>Status</Label>
                <Select value={gradeItem.status} onValueChange={(v) => setGradeItem({ ...gradeItem, status: v as typeof gradeItem.status })}>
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
              {gradeItem.status === "Graded" && (
                <div className="space-y-1">
                  <Label>Score (0–100%)</Label>
                  <Input type="number" min={0} max={100} value={gradeItem.score} onChange={(e) => setGradeItem({ ...gradeItem, score: e.target.value })} />
                </div>
              )}
              <div className="space-y-1">
                <Label>Feedback</Label>
                <Textarea value={gradeItem.feedback} onChange={(e) => setGradeItem({ ...gradeItem, feedback: e.target.value })} rows={3} />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setGradeItem(null)}>
                  Cancel
                </Button>
                <Button type="submit">Save grade</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
