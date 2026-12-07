import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Download, FileSpreadsheet } from "lucide-react";
import { useData } from "@/store/derived";
import { isTicketOpen, isTicketOverdue } from "@/lib/derive";
import { exportCSV, exportExcel, type ExportRow } from "@/lib/export";
import { average, fmtDate, fullName, ratio } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/shared/common";
import { EMPTY_SCOPE, ScopeFilters, matchesScope, type ScopeFilter } from "@/components/shared/scope-filters";

type ReportKey = "retention" | "attendance" | "onboarding" | "atRisk" | "support" | "certification";

const REPORT_META: { key: ReportKey; label: string; title: string; desc: string }[] = [
  { key: "retention", label: "Learner Retention", title: "Learner Retention by Programme & Cohort", desc: "Active, deferred, and withdrawn learner counts with retention percentage." },
  { key: "attendance", label: "Attendance", title: "Cohort & Learner Attendance Report", desc: "Session attendance rates and count of learners below high/medium risk thresholds." },
  { key: "onboarding", label: "Onboarding", title: "Onboarding Funnel & Completion Report", desc: "Step-by-step completion rates from Registration through LMS Access." },
  { key: "atRisk", label: "At-Risk Learners", title: "Flagged At-Risk Learners Report", desc: "Every High and Medium risk learner with rules triggered, metrics, and owner." },
  { key: "support", label: "Support Resolution", title: "Support Ticket Resolution & SLA Report", desc: "Volume, open/overdue count, escalations, and average resolution hours by category." },
  { key: "certification", label: "Certification", title: "Certification Completion & Readiness Report", desc: "Eligible, approved, issued, and in-progress counts across cohorts." },
];

export function ReportsPage() {
  const { db, idx } = useData();
  const [scope, setScope] = useState<ScopeFilter>(EMPTY_SCOPE);
  const [active, setActive] = useState<ReportKey>("retention");

  const scopedLearners = useMemo(() => db.learners.filter((l) => matchesScope(l, scope)), [db.learners, scope]);
  const learnerIds = useMemo(() => new Set(scopedLearners.map((l) => l.id)), [scopedLearners]);

  const scopedCohorts = useMemo(
    () =>
      db.cohorts.filter((c) => {
        const p = idx.programById.get(c.programId);
        if (scope.universityId !== "all" && p?.universityId !== scope.universityId) return false;
        if (scope.programId !== "all" && c.programId !== scope.programId) return false;
        if (scope.cohortId !== "all" && c.id !== scope.cohortId) return false;
        return true;
      }),
    [db.cohorts, idx.programById, scope],
  );

  const datasets = useMemo<Record<ReportKey, ExportRow[]>>(() => {
    // 1. Retention
    const retention: ExportRow[] = scopedCohorts.map((c) => {
      const prog = idx.programById.get(c.programId);
      const uni = prog ? idx.universityById.get(prog.universityId) : undefined;
      const members = scopedLearners.filter((l) => l.cohortId === c.id);
      const activeC = members.filter((l) => l.status === "Active").length;
      const deferred = members.filter((l) => l.status === "Deferred").length;
      const withdrawn = members.filter((l) => l.status === "Withdrawn").length;
      return {
        University: uni?.shortName ?? "",
        Programme: prog?.name ?? "",
        Cohort: c.name,
        "Total Allocated": members.length,
        Active: activeC,
        Deferred: deferred,
        Withdrawn: withdrawn,
        "Retention %": Number(ratio(activeC, members.length).toFixed(1)),
      };
    });

    // 2. Attendance
    const attendance: ExportRow[] = scopedCohorts.map((c) => {
      const prog = idx.programById.get(c.programId);
      const members = scopedLearners.filter((l) => l.cohortId === c.id && l.status === "Active");
      const atts = members.map((l) => idx.stats.get(l.id)!.attendancePct).filter((x): x is number => x !== null);
      const belowHigh = atts.filter((a) => a < db.settings.risk.highAttendanceBelow).length;
      const midBand = atts.filter((a) => a >= db.settings.risk.highAttendanceBelow && a < db.settings.risk.mediumAttendanceBelow).length;
      const healthy = atts.filter((a) => a >= db.settings.risk.mediumAttendanceBelow).length;
      return {
        Cohort: c.name,
        Programme: prog?.code ?? "",
        "Active Learners": members.length,
        "Sessions Held": (idx.sessionsByCohort.get(c.id) ?? []).filter((s) => new Date(s.date) <= idx.now).length,
        "Avg Attendance %": atts.length ? Number((average(atts) ?? 0).toFixed(1)) : 0,
        [`Below ${db.settings.risk.highAttendanceBelow}%`]: belowHigh,
        [`${db.settings.risk.highAttendanceBelow}-${db.settings.risk.mediumAttendanceBelow - 1}%`]: midBand,
        [`>= ${db.settings.risk.mediumAttendanceBelow}%`]: healthy,
      };
    });

    // 3. Onboarding
    const programs = db.programs.filter(
      (p) => (scope.universityId === "all" || p.universityId === scope.universityId) && (scope.programId === "all" || p.id === scope.programId),
    );
    const onboarding: ExportRow[] = programs.map((p) => {
      const list = scopedLearners.filter((l) => l.programId === p.id);
      const docs = list.filter((l) => !!l.onboarding.documentVerification).length;
      const enr = list.filter((l) => !!l.onboarding.enrolmentConfirmation).length;
      const coh = list.filter((l) => !!l.onboarding.cohortAllocation).length;
      const lms = list.filter((l) => !!l.onboarding.lmsAccess).length;
      return {
        Programme: p.name,
        Registered: list.length,
        "Docs Verified": docs,
        "Enrolment Confirmed": enr,
        "Cohort Allocated": coh,
        "LMS Access Ready": lms,
        "Completion %": Number(ratio(lms, list.length).toFixed(1)),
      };
    });

    // 4. At-Risk
    const atRisk: ExportRow[] = scopedLearners
      .map((l) => ({ l, s: idx.stats.get(l.id)! }))
      .filter(({ s }) => s.risk === "High" || s.risk === "Medium")
      .map(({ l, s }) => ({
        "Learner ID": l.id,
        "Full Name": fullName(l),
        Cohort: l.cohortId ? idx.cohortById.get(l.cohortId)?.name ?? "" : "",
        "Risk Level": s.risk,
        "Attendance %": s.attendancePct ?? "",
        "Days Inactive": s.daysInactive ?? "",
        "Missing Assignments": s.missingCount,
        Reasons: s.riskReasons.map((r) => r.detail).join(" | "),
        Owner: l.ownerId ? idx.facultyById.get(l.ownerId)?.name ?? "" : "Unassigned",
      }));

    // 5. Support Resolution
    const scopedTickets = db.tickets.filter((t) => learnerIds.has(t.learnerId));
    const categories = Array.from(new Set(scopedTickets.map((t) => t.category))).sort();
    const support: ExportRow[] = categories.map((cat) => {
      const list = scopedTickets.filter((t) => t.category === cat);
      const open = list.filter(isTicketOpen);
      const overdue = open.filter((t) => isTicketOverdue(t, idx.now));
      const resolved = list.filter((t) => t.resolvedAt);
      const avgHrs = average(resolved.map((t) => (new Date(t.resolvedAt!).getTime() - new Date(t.createdAt).getTime()) / 3600_000));
      return {
        Category: cat,
        "Total Tickets": list.length,
        Open: open.length,
        "Overdue SLA": overdue.length,
        Escalated: list.filter((t) => t.escalationLevel > 0).length,
        Resolved: resolved.length,
        "Avg Resolution (hrs)": avgHrs !== null ? Number(avgHrs.toFixed(1)) : "—",
      };
    });

    // 6. Certification
    const certification: ExportRow[] = scopedCohorts.map((c) => {
      const prog = idx.programById.get(c.programId);
      const members = scopedLearners.filter((l) => l.cohortId === c.id);
      const eligible = members.filter((l) => idx.stats.get(l.id)!.certificationStatus === "Eligible").length;
      const approved = members.filter((l) => idx.stats.get(l.id)!.certificationStatus === "Approved").length;
      const issued = members.filter((l) => idx.stats.get(l.id)!.certificationStatus === "Issued").length;
      const inProg = members.filter((l) => idx.stats.get(l.id)!.certificationStatus === "In progress").length;
      return {
        Cohort: c.name,
        Programme: prog?.name ?? "",
        "End Date": fmtDate(c.endDate),
        "Total Learners": members.length,
        "In Progress": inProg,
        Eligible: eligible,
        Approved: approved,
        Issued: issued,
        "Ready / Issued %": Number(ratio(eligible + approved + issued, members.length).toFixed(1)),
      };
    });

    return { retention, attendance, onboarding, atRisk, support, certification };
  }, [scopedCohorts, scopedLearners, learnerIds, db, idx, scope]);

  const currentRows = datasets[active];
  const columns = currentRows.length ? Object.keys(currentRows[0]!) : [];
  const meta = REPORT_META.find((m) => m.key === active)!;

  async function exportAllWorkbook() {
    await exportExcel("learner360-executive-reports", {
      Retention: datasets.retention,
      Attendance: datasets.attendance,
      Onboarding: datasets.onboarding,
      "At-Risk Learners": datasets.atRisk,
      "Support Resolution": datasets.support,
      Certification: datasets.certification,
    });
    toast.success("Downloaded 6-sheet Excel executive workbook");
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Reports & Exports"
        description="Live analytical reports generated from operational records with CSV and Excel (.xlsx) exports."
        actions={
          <>
            <ScopeFilters db={db} value={scope} onChange={setScope} compact />
            <Button size="sm" onClick={exportAllWorkbook}>
              <FileSpreadsheet className="h-3.5 w-3.5" /> Full Excel Workbook (6 sheets)
            </Button>
          </>
        }
      />

      <Tabs value={active} onValueChange={(v) => setActive(v as ReportKey)}>
        <TabsList>
          {REPORT_META.map((m) => (
            <TabsTrigger key={m.key} value={m.key}>
              {m.label} ({datasets[m.key].length})
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value={active}>
          <Card className="overflow-hidden">
            <CardHeader className="flex-col sm:flex-row sm:items-center justify-between gap-2 space-y-0 border-b border-slate-100">
              <div>
                <CardTitle>{meta.title}</CardTitle>
                <CardDescription>{meta.desc}</CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => {
                    exportCSV(`learner360-${active}`, currentRows);
                    toast.success(`Exported ${meta.label} as CSV`);
                  }}
                >
                  <Download className="h-3.5 w-3.5" /> Export CSV
                </Button>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => {
                    void exportExcel(`learner360-${active}`, currentRows);
                    toast.success(`Exported ${meta.label} as Excel`);
                  }}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" /> Export Excel (.xlsx)
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="max-h-[540px] overflow-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      {columns.map((c) => (
                        <TableHead key={c}>{c}</TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {currentRows.slice(0, 150).map((row, i) => (
                      <TableRow key={i}>
                        {columns.map((c) => (
                          <TableCell key={c} className="text-xs tabular-nums">
                            {String(row[c] ?? "")}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {currentRows.length > 150 && (
                <div className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
                  Showing first 150 of {currentRows.length} rows. Use Export CSV or Excel for the complete dataset.
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
