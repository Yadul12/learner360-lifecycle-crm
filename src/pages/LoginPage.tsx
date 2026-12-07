import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { CheckCircle2, Lock, ShieldCheck } from "lucide-react";
import { authMode, DEMO_CREDENTIALS, useAuth } from "@/store/auth";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

export function LoginPage() {
  const { signIn, demoSignIn } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState(DEMO_CREDENTIALS.email);
  const [password, setPassword] = useState(DEMO_CREDENTIALS.password);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const res = await signIn(email, password);
    setBusy(false);
    if (!res.ok) return setError(res.error ?? "Sign-in failed");
    navigate("/", { replace: true });
  }

  function handleDemo() {
    demoSignIn();
    navigate("/", { replace: true });
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50">
      {/* Left institutional panel */}
      <div className="lg:w-[440px] xl:w-[480px] shrink-0 bg-navy-900 text-white p-8 lg:p-12 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-600 text-base font-bold shadow">L3</div>
            <div>
              <div className="text-lg font-semibold tracking-tight">Learner360</div>
              <div className="text-xs text-navy-200">Learner Lifecycle &amp; Engagement CRM</div>
            </div>
          </div>

          <h1 className="mt-10 text-2xl font-semibold tracking-tight leading-snug">
            Centralised operations for every stage of the learner journey.
          </h1>
          <p className="mt-3 text-sm text-navy-200 leading-relaxed">
            Track registration, enrolment, onboarding, attendance, assessments, support SLAs, and certification readiness across universities and cohorts.
          </p>

          <ul className="mt-8 space-y-3 text-sm text-slate-200">
            {[
              "Transparent rule-based at-risk learner engine",
              "Step-by-step 7-stage onboarding and cohort allocation",
              "Real-time attendance, grading, and support ticket SLAs",
              "Automated certification readiness and CSV / Excel reporting",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-blue-400 shrink-0 mt-0.5" />
                <span className="text-xs leading-5 text-slate-200">{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-10 pt-6 border-t border-navy-800 text-xs text-navy-200 flex items-center justify-between">
          <span>Education Operations Suite</span>
          <Badge variant="outline" className="border-navy-600 bg-navy-800 text-navy-100">
            {authMode === "supabase" ? "Supabase Auth" : "Local Demo Mode"}
          </Badge>
        </div>
      </div>

      {/* Right sign-in card */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-7 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Sign in to workspace</h2>
              <p className="text-xs text-slate-500 mt-0.5">Use your operations account or enter Demo Mode directly.</p>
            </div>
            <div className="rounded-full bg-blue-50 p-2 text-blue-600">
              <Lock className="h-4 w-4" />
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="login-email">Work email</Label>
              <Input id="login-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="login-password">Password</Label>
              <Input id="login-password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>

            {error && <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>}

            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Signing in…" : "Sign in"}
            </Button>
          </form>

          <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
            <div className="h-px flex-1 bg-slate-200" />
            <span>or quick demo access</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          <Button type="button" variant="outline" className="w-full" onClick={handleDemo}>
            <ShieldCheck className="h-4 w-4 text-blue-600" /> Enter Demo Workspace (Ananya Rao · Program Manager)
          </Button>

          <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 space-y-1">
            <div className="font-medium text-slate-800">Demo credentials</div>
            <div className="flex justify-between">
              <span className="text-slate-500">Email:</span>
              <code className="font-mono text-slate-800">{DEMO_CREDENTIALS.email}</code>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Password:</span>
              <code className="font-mono text-slate-800">{DEMO_CREDENTIALS.password}</code>
            </div>
            <p className="text-[11px] text-slate-500 pt-1">
              Pre-seeded with 500 learners, 3 universities, 6 programs, 12 cohorts, 30 faculty, 100 tickets, 1,500 attendance records, and 1,000 assignment records. Edits persist in local storage.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
