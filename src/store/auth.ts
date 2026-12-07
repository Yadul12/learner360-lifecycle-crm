import { create } from "zustand";
import { supabase, supabaseConfigured } from "@/lib/supabase";

export const DEMO_CREDENTIALS = { email: "demo@learner360.app", password: "Learner360!" };

export interface AppUser {
  id: string;
  name: string;
  email: string;
  role: string;
  staffId: string | null; // links to a Faculty record for "assigned to me"
  provider: "demo" | "supabase";
}

const DEMO_USER: AppUser = {
  id: "demo-user",
  name: "Ananya Rao",
  email: DEMO_CREDENTIALS.email,
  role: "Program Manager",
  staffId: "F-001",
  provider: "demo",
};

const SESSION_KEY = "learner360:session";

interface AuthState {
  user: AppUser | null;
  checked: boolean;
  restore: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signUp: (name: string, email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  demoSignIn: () => void;
  signOut: () => Promise<void>;
}

function persist(user: AppUser | null) {
  if (user) localStorage.setItem(SESSION_KEY, JSON.stringify(user));
  else localStorage.removeItem(SESSION_KEY);
}

export const useAuth = create<AuthState>((set) => ({
  user: null,
  checked: false,

  restore: async () => {
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      const u = data.session?.user;
      if (u) {
        const user: AppUser = {
          id: u.id,
          name: (u.user_metadata?.name as string) || u.email!.split("@")[0]!,
          email: u.email!,
          role: (u.user_metadata?.role as string) || "Program Manager",
          staffId: null,
          provider: "supabase",
        };
        set({ user, checked: true });
        return;
      }
    }
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      set({ user: raw ? (JSON.parse(raw) as AppUser) : null, checked: true });
    } catch {
      set({ user: null, checked: true });
    }
  },

  signIn: async (email, password) => {
    const e = email.trim().toLowerCase();
    if (e === DEMO_CREDENTIALS.email && password === DEMO_CREDENTIALS.password) {
      persist(DEMO_USER);
      set({ user: DEMO_USER });
      return { ok: true };
    }
    if (supabase) {
      const { data, error } = await supabase.auth.signInWithPassword({ email: e, password });
      if (error || !data.user) return { ok: false, error: error?.message ?? "Sign-in failed" };
      const user: AppUser = {
        id: data.user.id,
        name: (data.user.user_metadata?.name as string) || e.split("@")[0]!,
        email: e,
        role: (data.user.user_metadata?.role as string) || "Program Manager",
        staffId: null,
        provider: "supabase",
      };
      set({ user });
      return { ok: true };
    }
    return { ok: false, error: "Invalid credentials. In demo mode use the demo account shown below." };
  },

  signUp: async (name, email, password) => {
    if (!supabase) return { ok: false, error: "Sign-up requires Supabase to be configured." };
    const { error } = await supabase.auth.signUp({ email, password, options: { data: { name, role: "Program Manager" } } });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  },

  demoSignIn: () => {
    persist(DEMO_USER);
    set({ user: DEMO_USER });
  },

  signOut: async () => {
    if (supabase) await supabase.auth.signOut();
    persist(null);
    set({ user: null });
  },
}));

export const authMode = supabaseConfigured ? "supabase" : "demo";
