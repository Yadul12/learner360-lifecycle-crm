import type { Database } from "@/types";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { RotateCcw } from "lucide-react";

export interface ScopeFilter {
  universityId: string;
  programId: string;
  cohortId: string;
}

export const EMPTY_SCOPE: ScopeFilter = { universityId: "all", programId: "all", cohortId: "all" };

/** Cascading University -> Program -> Cohort filter bar. */
export function ScopeFilters({
  db,
  value,
  onChange,
  compact = false,
}: {
  db: Database;
  value: ScopeFilter;
  onChange: (next: ScopeFilter) => void;
  compact?: boolean;
}) {
  const programs = value.universityId === "all" ? db.programs : db.programs.filter((p) => p.universityId === value.universityId);
  const cohorts =
    value.programId !== "all"
      ? db.cohorts.filter((c) => c.programId === value.programId)
      : value.universityId !== "all"
        ? db.cohorts.filter((c) => programs.some((p) => p.id === c.programId))
        : db.cohorts;

  const dirty = value.universityId !== "all" || value.programId !== "all" || value.cohortId !== "all";
  const w = compact ? "w-[165px]" : "w-full sm:w-[190px]";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select
        value={value.universityId}
        onValueChange={(u) => onChange({ universityId: u, programId: "all", cohortId: "all" })}
      >
        <SelectTrigger className={`h-8 text-xs ${w}`}>
          <SelectValue placeholder="All universities" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All universities</SelectItem>
          {db.universities.map((u) => (
            <SelectItem key={u.id} value={u.id}>
              {u.shortName} — {u.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={value.programId}
        onValueChange={(p) => onChange({ ...value, programId: p, cohortId: "all" })}
      >
        <SelectTrigger className={`h-8 text-xs ${w}`}>
          <SelectValue placeholder="All programs" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All programs</SelectItem>
          {programs.map((p) => (
            <SelectItem key={p.id} value={p.id}>
              {p.code} — {p.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={value.cohortId} onValueChange={(c) => onChange({ ...value, cohortId: c })}>
        <SelectTrigger className={`h-8 text-xs ${w}`}>
          <SelectValue placeholder="All cohorts" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All cohorts</SelectItem>
          {cohorts.map((c) => (
            <SelectItem key={c.id} value={c.id}>
              {c.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {dirty && (
        <Button variant="ghost" size="xs" onClick={() => onChange(EMPTY_SCOPE)} className="text-slate-500">
          <RotateCcw className="h-3 w-3" /> Reset
        </Button>
      )}
    </div>
  );
}

export function matchesScope(learner: { universityId: string; programId: string; cohortId: string | null }, scope: ScopeFilter) {
  if (scope.universityId !== "all" && learner.universityId !== scope.universityId) return false;
  if (scope.programId !== "all" && learner.programId !== scope.programId) return false;
  if (scope.cohortId !== "all" && learner.cohortId !== scope.cohortId) return false;
  return true;
}
