import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { CollectionKey, Database } from "@/types";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseConfigured = !!(url && anonKey && url.startsWith("http"));

export const supabase: SupabaseClient | null = supabaseConfigured ? createClient(url!, anonKey!) : null;

/** Collection → PostgreSQL table (see supabase/schema.sql). */
export const TABLES: Record<CollectionKey, string> = {
  universities: "universities",
  programs: "programs",
  cohorts: "cohorts",
  faculty: "faculty",
  learners: "learners",
  sessions: "sessions",
  attendance: "attendance_records",
  assignments: "assignments",
  submissions: "assignment_records",
  activities: "activities",
  tickets: "tickets",
  templates: "message_templates",
  communications: "communications",
  savedViews: "saved_views",
};

const toSnake = (s: string) => s.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
const toCamel = (s: string) => s.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

export function toRow(obj: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) out[toSnake(k)] = v === undefined ? null : v;
  return out;
}

export function fromRow<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) out[toCamel(k)] = v;
  return out as T;
}

async function fetchAll(table: string) {
  if (!supabase) return [];
  const pageSize = 1000;
  let from = 0;
  const rows: Record<string, unknown>[] = [];
  for (;;) {
    const { data, error } = await supabase.from(table).select("*").range(from, from + pageSize - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) break;
    from += pageSize;
  }
  return rows;
}

export async function loadRemote(): Promise<Partial<Database> | null> {
  if (!supabase) return null;
  const result: Partial<Database> = {};
  for (const [key, table] of Object.entries(TABLES) as [CollectionKey, string][]) {
    const rows = await fetchAll(table);
    (result as Record<string, unknown>)[key] = rows.map((r) => fromRow(r));
  }
  const { data } = await supabase.from("app_settings").select("*").eq("id", 1).maybeSingle();
  if (data?.data) result.settings = data.data as Database["settings"];
  return result;
}

export async function upsertRemote(key: CollectionKey, rows: { id: string }[]) {
  if (!supabase || !rows.length) return;
  const table = TABLES[key];
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500).map((r) => toRow(r as unknown as Record<string, unknown>));
    const { error } = await supabase.from(table).upsert(chunk);
    if (error) throw error;
  }
}

export async function deleteRemote(key: CollectionKey, ids: string[]) {
  if (!supabase || !ids.length) return;
  for (let i = 0; i < ids.length; i += 200) {
    const { error } = await supabase.from(TABLES[key]).delete().in("id", ids.slice(i, i + 200));
    if (error) throw error;
  }
}

export async function saveRemoteSettings(settings: Database["settings"]) {
  if (!supabase) return;
  const { error } = await supabase.from("app_settings").upsert({ id: 1, data: settings });
  if (error) throw error;
}
