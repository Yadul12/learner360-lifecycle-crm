import { useDB } from "@/store/db";
import type { Database } from "@/types";
import { buildIndex, type DerivedIndex } from "@/lib/derive";

let cache: { db: Database | null; idx: DerivedIndex | null } = { db: null, idx: null };

/** Memoised derived index for a given db snapshot (shared across components). */
export function getIndex(db: Database): DerivedIndex {
  if (cache.db !== db || !cache.idx) {
    cache = { db, idx: buildIndex(db, new Date()) };
  }
  return cache.idx!;
}

/** React hook: returns { db, idx } and re-renders when data changes. */
export function useData() {
  const db = useDB((s) => s.db);
  return { db, idx: getIndex(db) };
}
