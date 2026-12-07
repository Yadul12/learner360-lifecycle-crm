import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertCircle, CheckCircle2, Copy, Download, FileSpreadsheet, Upload } from "lucide-react";
import { useData } from "@/store/derived";
import { importLearners } from "@/store/actions";
import { IMPORT_COLUMNS, parseLearnerCsv, sampleCsv, type ImportRow } from "@/lib/csvImport";
import { downloadText } from "@/lib/export";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function CsvImportModal({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { db } = useData();
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [filename, setFilename] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const counts = useMemo(
    () => ({
      valid: rows.filter((r) => r.status === "valid").length,
      duplicate: rows.filter((r) => r.status === "duplicate").length,
      error: rows.filter((r) => r.status === "error").length,
    }),
    [rows],
  );

  function handleFile(file: File | undefined) {
    if (!file) return;
    setFilename(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? "");
      setRows(parseLearnerCsv(text, db));
    };
    reader.readAsText(file);
  }

  function handleLoadSample() {
    // Include one existing learner email so users can see duplicate detection live
    const existing = db.learners[0];
    const sample =
      sampleCsv(db) +
      (existing
        ? `\n${existing.firstName},${existing.lastName},${existing.email},${existing.phone},${db.universities[0]!.shortName},${db.programs[0]!.code},1997-05-11,Bengaluru`
        : "");
    setFilename("sample-import-with-duplicate.csv");
    setRows(parseLearnerCsv(sample, db));
  }

  function handleImport() {
    const inputs = rows.filter((r) => r.status === "valid" && r.input).map((r) => r.input!);
    const res = importLearners(inputs);
    if (!res.ok) return toast.error(res.error);
    toast.success(`Imported ${res.value} learner${res.value > 1 ? "s" : ""}${counts.duplicate ? ` (${counts.duplicate} duplicate skipped)` : ""}`);
    setRows([]);
    setFilename("");
    onOpenChange(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setRows([]);
          setFilename("");
        }
        onOpenChange(o);
      }}
    >
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Bulk CSV learner import</DialogTitle>
          <DialogDescription>
            Upload a CSV file to add multiple learners at once. Records are validated and checked for duplicate emails, phones, and name + date of birth.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-4">
            <div className="flex items-center gap-3">
              <div className="rounded-md bg-blue-50 p-2 text-blue-600">
                <FileSpreadsheet className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-medium text-slate-800">{filename || "Choose a CSV file to inspect"}</p>
                <p className="text-xs text-slate-500">Expected columns: {IMPORT_COLUMNS.join(", ")}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => handleFile(e.target.files?.[0])} />
              <Button variant="outline" size="sm" onClick={() => downloadText("learner360-import-template.csv", sampleCsv(db), "text/csv")}>
                <Download className="h-3.5 w-3.5" /> Template CSV
              </Button>
              <Button variant="outline" size="sm" onClick={handleLoadSample}>
                Load test sample
              </Button>
              <Button size="sm" onClick={() => fileRef.current?.click()}>
                <Upload className="h-3.5 w-3.5" /> Select CSV
              </Button>
            </div>
          </div>

          {rows.length > 0 && (
            <>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="success">
                  <CheckCircle2 className="h-3 w-3" /> {counts.valid} ready to import
                </Badge>
                <Badge variant="warning">
                  <Copy className="h-3 w-3" /> {counts.duplicate} duplicate{counts.duplicate === 1 ? "" : "s"} detected (skipped)
                </Badge>
                <Badge variant="danger">
                  <AlertCircle className="h-3 w-3" /> {counts.error} error{counts.error === 1 ? "" : "s"}
                </Badge>
              </div>

              <div className="max-h-72 overflow-y-auto rounded-md border border-slate-200">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12">Row</TableHead>
                      <TableHead>Learner</TableHead>
                      <TableHead>Email / Phone</TableHead>
                      <TableHead>Program</TableHead>
                      <TableHead>Validation</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((r) => (
                      <TableRow key={r.line}>
                        <TableCell className="tabular-nums text-xs text-slate-500">{r.line}</TableCell>
                        <TableCell className="font-medium text-slate-800">
                          {r.raw.first_name} {r.raw.last_name}
                        </TableCell>
                        <TableCell className="text-xs">
                          <div>{r.raw.email}</div>
                          <div className="text-slate-500">{r.raw.phone}</div>
                        </TableCell>
                        <TableCell className="text-xs">{r.raw.program}</TableCell>
                        <TableCell className="text-xs">
                          {r.status === "valid" && <Badge variant="success">Valid</Badge>}
                          {r.status === "duplicate" && (
                            <div className="space-y-0.5">
                              <Badge variant="warning">Duplicate</Badge>
                              <div className="text-[11px] text-amber-800">{r.messages[0]}</div>
                            </div>
                          )}
                          {r.status === "error" && (
                            <div className="space-y-0.5">
                              <Badge variant="danger">Error</Badge>
                              <div className="text-[11px] text-red-700">{r.messages.join("; ")}</div>
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={counts.valid === 0} onClick={handleImport}>
            Import {counts.valid} valid learner{counts.valid === 1 ? "" : "s"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
