import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Database, Download, RotateCcw, Save } from "lucide-react";
import { useDB } from "@/store/db";
import { useData } from "@/store/derived";
import { DEFAULT_SETTINGS } from "@/data/seed";
import { buildIndex } from "@/lib/derive";
import { downloadText } from "@/lib/export";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label } from "@/components/ui/input";
import { Switch } from "@/components/ui/controls";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog, PageHeader } from "@/components/shared/common";

export function SettingsPage() {
  const { db } = useData();
  const mode = useDB((s) => s.mode);
  const lastSavedAt = useDB((s) => s.lastSavedAt);
  const updateSettings = useDB((s) => s.updateSettings);
  const resetDemo = useDB((s) => s.resetDemo);

  const [orgName, setOrgName] = useState(db.settings.organisationName);
  const [risk, setRisk] = useState(db.settings.risk);
  const [cert, setCert] = useState(db.settings.certification);
  const [sla, setSla] = useState(db.settings.sla);
  const [resetOpen, setResetOpen] = useState(false);

  // Live impact preview for risk threshold edits
  const riskPreview = useMemo(() => {
    const previewIdx = buildIndex({ ...db, settings: { ...db.settings, risk } });
    let high = 0;
    let medium = 0;
    let low = 0;
    for (const s of previewIdx.stats.values()) {
      if (s.risk === "High") high++;
      else if (s.risk === "Medium") medium++;
      else if (s.risk === "Low") low++;
    }
    return { high, medium, low };
  }, [db, risk]);

  function handleSavePolicies(e: React.FormEvent) {
    e.preventDefault();
    if (risk.highAttendanceBelow >= risk.mediumAttendanceBelow) {
      return toast.error("High-risk attendance threshold must be lower than Medium-risk threshold");
    }
    updateSettings({ organisationName: orgName.trim() || DEFAULT_SETTINGS.organisationName, risk, certification: cert, sla });
    toast.success("Workspace settings saved — all live metrics recalculated");
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Settings & Configuration"
        description="Configure risk rules, certification requirements, SLA policies, institutional structure, and data storage."
      />

      <Tabs defaultValue="policies">
        <TabsList>
          <TabsTrigger value="policies">Risk, Certification &amp; SLAs</TabsTrigger>
          <TabsTrigger value="institutions">Universities &amp; Programs ({db.programs.length})</TabsTrigger>
          <TabsTrigger value="staff">Faculty &amp; Staff ({db.faculty.length})</TabsTrigger>
          <TabsTrigger value="storage">Data &amp; Environment</TabsTrigger>
        </TabsList>

        <TabsContent value="policies">
          <form onSubmit={handleSavePolicies} className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Organisation</CardTitle>
              </CardHeader>
              <CardContent className="max-w-md space-y-1.5">
                <Label htmlFor="org-name">Workspace / Institution Group Name</Label>
                <Input id="org-name" value={orgName} onChange={(e) => setOrgName(e.target.value)} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex-col sm:flex-row sm:items-center justify-between gap-2 space-y-0">
                <div>
                  <CardTitle>At-Risk Classification Thresholds</CardTitle>
                  <CardDescription>Changes immediately recalculate risk badges, dashboards, and alerts.</CardDescription>
                </div>
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-slate-500">Live preview:</span>
                  <Badge variant="danger">{riskPreview.high} High</Badge>
                  <Badge variant="warning">{riskPreview.medium} Medium</Badge>
                  <Badge variant="success">{riskPreview.low} Low</Badge>
                </div>
              </CardHeader>
              <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <Label>High risk: attendance below (%)</Label>
                  <Input type="number" min={10} max={90} value={risk.highAttendanceBelow} onChange={(e) => setRisk({ ...risk, highAttendanceBelow: Number(e.target.value) })} />
                </div>
                <div className="space-y-1">
                  <Label>Medium risk: attendance below (%)</Label>
                  <Input type="number" min={20} max={95} value={risk.mediumAttendanceBelow} onChange={(e) => setRisk({ ...risk, mediumAttendanceBelow: Number(e.target.value) })} />
                </div>
                <div className="space-y-1">
                  <Label>High risk: inactivity days (≥)</Label>
                  <Input type="number" min={3} max={60} value={risk.inactivityDaysHigh} onChange={(e) => setRisk({ ...risk, inactivityDaysHigh: Number(e.target.value) })} />
                </div>
                <div className="space-y-1">
                  <Label>High risk: missing assignments (≥)</Label>
                  <Input type="number" min={1} max={10} value={risk.missingAssignmentsHigh} onChange={(e) => setRisk({ ...risk, missingAssignmentsHigh: Number(e.target.value) })} />
                </div>
                <div className="space-y-1">
                  <Label>Medium risk: overdue assignments (≥)</Label>
                  <Input type="number" min={1} max={10} value={risk.overdueAssignmentsMedium} onChange={(e) => setRisk({ ...risk, overdueAssignmentsMedium: Number(e.target.value) })} />
                </div>
                <div className="space-y-1">
                  <Label>Min sessions before attendance check</Label>
                  <Input type="number" min={1} max={10} value={risk.minSessionsForAttendance} onChange={(e) => setRisk({ ...risk, minSessionsForAttendance: Number(e.target.value) })} />
                </div>
              </CardContent>
            </Card>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Card>
                <CardHeader>
                  <CardTitle>Certification Eligibility Requirements</CardTitle>
                  <CardDescription>All enabled criteria must be met before approval.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <Label>Min attendance (%)</Label>
                      <Input type="number" min={0} max={100} value={cert.minAttendance} onChange={(e) => setCert({ ...cert, minAttendance: Number(e.target.value) })} />
                    </div>
                    <div className="space-y-1">
                      <Label>Min assignments (%)</Label>
                      <Input type="number" min={0} max={100} value={cert.minAssignmentCompletion} onChange={(e) => setCert({ ...cert, minAssignmentCompletion: Number(e.target.value) })} />
                    </div>
                    <div className="space-y-1">
                      <Label>Min avg score (%)</Label>
                      <Input type="number" min={0} max={100} value={cert.minAverageScore} onChange={(e) => setCert({ ...cert, minAverageScore: Number(e.target.value) })} />
                    </div>
                  </div>
                  <div className="space-y-2.5 pt-2">
                    <label className="flex items-center justify-between text-xs text-slate-700">
                      <span>Require 7/7 onboarding steps complete</span>
                      <Switch checked={cert.requireOnboardingComplete} onCheckedChange={(v) => setCert({ ...cert, requireOnboardingComplete: v })} />
                    </label>
                    <label className="flex items-center justify-between text-xs text-slate-700">
                      <span>Require zero open payment / certification tickets</span>
                      <Switch checked={cert.requireNoOpenBlockingTickets} onCheckedChange={(v) => setCert({ ...cert, requireNoOpenBlockingTickets: v })} />
                    </label>
                    <label className="flex items-center justify-between text-xs text-slate-700">
                      <span>Require cohort programme duration completed</span>
                      <Switch checked={cert.requireCohortCompleted} onCheckedChange={(v) => setCert({ ...cert, requireCohortCompleted: v })} />
                    </label>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Support SLA Targets (hours)</CardTitle>
                  <CardDescription>Resolution deadlines automatically assigned to new tickets.</CardDescription>
                </CardHeader>
                <CardContent className="grid grid-cols-2 gap-3">
                  {(["Urgent", "High", "Medium", "Low"] as const).map((p) => (
                    <div key={p} className="space-y-1">
                      <Label>{p} priority (hours)</Label>
                      <Input type="number" min={1} max={720} value={sla[p]} onChange={(e) => setSla({ ...sla, [p]: Number(e.target.value) })} />
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>

            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setRisk(DEFAULT_SETTINGS.risk);
                  setCert(DEFAULT_SETTINGS.certification);
                  setSla(DEFAULT_SETTINGS.sla);
                  toast.message("Loaded default policy values — click Save to apply");
                }}
              >
                Load defaults
              </Button>
              <Button type="submit">
                <Save className="h-3.5 w-3.5" /> Save all policies
              </Button>
            </div>
          </form>
        </TabsContent>

        <TabsContent value="institutions">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {db.universities.map((u) => {
              const progs = db.programs.filter((p) => p.universityId === u.id);
              return (
                <Card key={u.id}>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle>{u.name}</CardTitle>
                      <Badge variant="default">{u.shortName}</Badge>
                    </div>
                    <CardDescription>{u.city}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 text-xs">
                    {progs.map((p) => {
                      const cCount = db.cohorts.filter((c) => c.programId === p.id).length;
                      const lCount = db.learners.filter((l) => l.programId === p.id).length;
                      return (
                        <div key={p.id} className="rounded-md border border-slate-200 p-2.5">
                          <div className="font-medium text-slate-900">{p.name}</div>
                          <div className="text-slate-500 mt-0.5">
                            {p.code} · {p.durationWeeks} weeks · {cCount} cohorts · {lCount} learners
                          </div>
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </TabsContent>

        <TabsContent value="staff">
          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ID</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Department</TableHead>
                  <TableHead>University</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {db.faculty.map((f) => (
                  <TableRow key={f.id}>
                    <TableCell className="font-mono text-xs text-slate-500">{f.id}</TableCell>
                    <TableCell className="font-medium text-slate-900">{f.name}</TableCell>
                    <TableCell className="text-xs text-slate-600">{f.email}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{f.role}</Badge>
                    </TableCell>
                    <TableCell className="text-xs text-slate-600">{f.department}</TableCell>
                    <TableCell className="text-xs text-slate-600">
                      {db.universities.find((u) => u.id === f.universityId)?.shortName}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        <TabsContent value="storage">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Database className="h-4 w-4 text-blue-600" /> Storage &amp; Database Connection
              </CardTitle>
              <CardDescription>Learner360 connects to Supabase PostgreSQL when environment variables are present, or runs persistent local Demo Mode.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-md border border-slate-200 p-3">
                  <div className="text-slate-500">Active Mode</div>
                  <div className="mt-1 font-semibold text-slate-900">{mode === "supabase" ? "Supabase PostgreSQL" : "Persistent Local Demo"}</div>
                </div>
                <div className="rounded-md border border-slate-200 p-3">
                  <div className="text-slate-500">Learners / Tickets</div>
                  <div className="mt-1 font-semibold text-slate-900 tabular-nums">
                    {db.learners.length} / {db.tickets.length}
                  </div>
                </div>
                <div className="rounded-md border border-slate-200 p-3">
                  <div className="text-slate-500">Attendance / Assignments</div>
                  <div className="mt-1 font-semibold text-slate-900 tabular-nums">
                    {db.attendance.length} / {db.submissions.length}
                  </div>
                </div>
                <div className="rounded-md border border-slate-200 p-3">
                  <div className="text-slate-500">Last persisted</div>
                  <div className="mt-1 font-semibold text-slate-900">{lastSavedAt ? new Date(lastSavedAt).toLocaleTimeString() : "Synced"}</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    downloadText("learner360-backup.json", JSON.stringify(db, null, 2), "application/json");
                    toast.success("Downloaded JSON snapshot");
                  }}
                >
                  <Download className="h-3.5 w-3.5" /> Export JSON backup
                </Button>
                <Button variant="destructive" size="sm" onClick={() => setResetOpen(true)}>
                  <RotateCcw className="h-3.5 w-3.5" /> Reset demo dataset
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title="Reset all data to initial demo seed?"
        description="Restores the 500 seeded learners, 3 universities, 6 programs, 12 cohorts, 30 faculty, 100 tickets, 1,500 attendance records, and 1,000 assignment records."
        confirmLabel="Reset dataset"
        destructive
        onConfirm={() => {
          resetDemo();
          toast.success("Demo dataset restored");
        }}
      />
    </div>
  );
}
