// ─────────────────────────────────────────────────────────────────────────────
// Central data store (zustand).
// • Demo mode: data persisted to localStorage (survives reloads).
// • Supabase mode: data loaded from PostgreSQL; every mutation is written
//   through to Supabase and also cached locally.
// ─────────────────────────────────────────────────────────────────────────────
import { create } from "zustand";
import { toast } from "sonner";
import type { AppSettings, CollectionKey, Database, ID } from "@/types";
import { DB_VERSION, DEFAULT_SETTINGS, generateSeed } from "@/data/seed";
import { deleteRemote, loadRemote, saveRemoteSettings, supabaseConfigured, upsertRemote } from "@/lib/supabase";

const STORAGE_KEY = "learner360:db";

type Row<K extends CollectionKey> = Database[K][number];

export interface DBState {
  db: Database;
  ready: boolean;
  mode: "demo" | "supabase";
  syncError: string | null;
  lastSavedAt: string | null;
  init: () => Promise<void>;
  insert: <K extends CollectionKey>(key: K, rows: Row<K> | Row<K>[]) => void;
  update: <K extends CollectionKey>(key: K, id: ID, patch: Partial<Row<K>> | ((row: Row<K>) => Row<K>)) => void;
  updateMany: <K extends CollectionKey>(key: K, ids: ID[], fn: (row: Row<K>) => Row<K>) => void;
  remove: <K extends CollectionKey>(key: K, ids: ID[]) => void;
  /** Apply several collection changes atomically (one re-render, one save). */
  transact: (fn: (draft: Database) => Database, changed?: Partial<Record<CollectionKey, { upsert?: ID[]; delete?: ID[] }>>) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  markNotificationsRead: (ids: ID[]) => void;
  resetDemo: () => void;
}

function emptyDb(): Database {
  return {
    version: DB_VERSION,
    seededAt: new Date().toISOString(),
    universities: [],
    programs: [],
    cohorts: [],
    faculty: [],
    learners: [],
    sessions: [],
    attendance: [],
    assignments: [],
    submissions: [],
    activities: [],
    tickets: [],
    templates: [],
    communications: [],
    savedViews: [],
    settings: structuredClone(DEFAULT_SETTINGS),
    readNotifications: [],
  };
}

function loadLocal(): Database | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Database;
    if (parsed.version !== DB_VERSION) return null;
    // forward-compatible settings merge
    parsed.settings = {
      ...DEFAULT_SETTINGS,
      ...parsed.settings,
      risk: { ...DEFAULT_SETTINGS.risk, ...parsed.settings?.risk },
      certification: { ...DEFAULT_SETTINGS.certification, ...parsed.settings?.certification },
      sla: { ...DEFAULT_SETTINGS.sla, ...parsed.settings?.sla },
    };
    return parsed;
  } catch {
    return null;
  }
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleSave(get: () => DBState, set: (p: Partial<DBState>) => void) {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(get().db));
      set({ lastSavedAt: new Date().toISOString() });
    } catch (e) {
      console.warn("Learner360: could not persist to localStorage", e);
      toast.error("Browser storage is full — changes are kept for this session only.");
    }
  }, 250);
}

function remoteSync(task: () => Promise<void>, set: (p: Partial<DBState>) => void) {
  if (!supabaseConfigured) return;
  task().then(
    () => set({ syncError: null }),
    (err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      set({ syncError: msg });
      toast.error(`Supabase sync failed: ${msg}`);
    },
  );
}

export const useDB = create<DBState>((set, get) => ({
  db: emptyDb(),
  ready: false,
  mode: supabaseConfigured ? "supabase" : "demo",
  syncError: null,
  lastSavedAt: null,

  init: async () => {
    if (get().ready) return;
    if (supabaseConfigured) {
      try {
        const remote = await loadRemote();
        if (remote && remote.learners && remote.learners.length > 0) {
          const db = { ...emptyDb(), ...remote, settings: { ...DEFAULT_SETTINGS, ...(remote.settings ?? {}) } } as Database;
          set({ db, ready: true });
          scheduleSave(get, set);
          return;
        }
        // Empty project: seed Supabase with demo data
        const seeded = generateSeed();
        set({ db: seeded, ready: true });
        scheduleSave(get, set);
        remoteSync(async () => {
          const order: CollectionKey[] = ["universities", "programs", "faculty", "cohorts", "learners", "sessions", "assignments", "attendance", "submissions", "activities", "tickets", "templates", "communications", "savedViews"];
          for (const k of order) await upsertRemote(k, seeded[k] as { id: string }[]);
          await saveRemoteSettings(seeded.settings);
        }, set);
        toast.message("Seeding Supabase with demo data…");
        return;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        console.error("Supabase load failed, falling back to local demo data", e);
        set({ syncError: msg, mode: "demo" });
        toast.error("Could not reach Supabase — running in local demo mode.");
      }
    }
    const local = loadLocal();
    if (local) {
      set({ db: local, ready: true });
      return;
    }
    const seeded = generateSeed();
    set({ db: seeded, ready: true });
    scheduleSave(get, set);
  },

  insert: (key, rows) => {
    const list = Array.isArray(rows) ? rows : [rows];
    set((s) => ({ db: { ...s.db, [key]: [...list, ...(s.db[key] as unknown[])] } as Database }));
    scheduleSave(get, set);
    remoteSync(() => upsertRemote(key, list as { id: string }[]), set);
  },

  update: (key, id, patch) => {
    let updated: Row<typeof key> | null = null;
    set((s) => ({
      db: {
        ...s.db,
        [key]: (s.db[key] as Row<typeof key>[]).map((row) => {
          if ((row as { id: string }).id !== id) return row;
          updated = typeof patch === "function" ? patch(row) : ({ ...row, ...patch } as Row<typeof key>);
          return updated;
        }),
      } as Database,
    }));
    scheduleSave(get, set);
    if (updated) remoteSync(() => upsertRemote(key, [updated as { id: string }]), set);
  },

  updateMany: (key, ids, fn) => {
    const idSet = new Set(ids);
    const changed: { id: string }[] = [];
    set((s) => ({
      db: {
        ...s.db,
        [key]: (s.db[key] as Row<typeof key>[]).map((row) => {
          if (!idSet.has((row as { id: string }).id)) return row;
          const next = fn(row);
          changed.push(next as { id: string });
          return next;
        }),
      } as Database,
    }));
    scheduleSave(get, set);
    remoteSync(() => upsertRemote(key, changed), set);
  },

  remove: (key, ids) => {
    const idSet = new Set(ids);
    set((s) => ({ db: { ...s.db, [key]: (s.db[key] as { id: string }[]).filter((r) => !idSet.has(r.id)) } as Database }));
    scheduleSave(get, set);
    remoteSync(() => deleteRemote(key, ids), set);
  },

  transact: (fn, changed) => {
    const next = fn(get().db);
    set({ db: next });
    scheduleSave(get, set);
    if (changed) {
      remoteSync(async () => {
        for (const [key, ch] of Object.entries(changed) as [CollectionKey, { upsert?: ID[]; delete?: ID[] }][]) {
          if (ch.upsert?.length) {
            const ids = new Set(ch.upsert);
            await upsertRemote(key, (next[key] as { id: string }[]).filter((r) => ids.has(r.id)));
          }
          if (ch.delete?.length) await deleteRemote(key, ch.delete);
        }
      }, set);
    }
  },

  updateSettings: (patch) => {
    set((s) => ({ db: { ...s.db, settings: { ...s.db.settings, ...patch } } }));
    scheduleSave(get, set);
    remoteSync(() => saveRemoteSettings(get().db.settings), set);
  },

  markNotificationsRead: (ids) => {
    set((s) => ({ db: { ...s.db, readNotifications: Array.from(new Set([...s.db.readNotifications, ...ids])) } }));
    scheduleSave(get, set);
  },

  resetDemo: () => {
    const seeded = generateSeed();
    set({ db: seeded });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
    } catch {
      /* ignore */
    }
    if (supabaseConfigured) {
      remoteSync(async () => {
        const order: CollectionKey[] = ["universities", "programs", "faculty", "cohorts", "learners", "sessions", "assignments", "attendance", "submissions", "activities", "tickets", "templates", "communications", "savedViews"];
        for (const k of order) await upsertRemote(k, seeded[k] as { id: string }[]);
        await saveRemoteSettings(seeded.settings);
      }, set);
    }
  },
}));
