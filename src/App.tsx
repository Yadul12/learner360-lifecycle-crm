import { useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "sonner";
import { useAuth } from "@/store/auth";
import { useDB } from "@/store/db";
import { AppShell } from "@/components/layout/AppShell";
import { LoginPage } from "@/pages/LoginPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { LearnersPage } from "@/pages/LearnersPage";
import { LearnerProfilePage } from "@/pages/LearnerProfilePage";
import { EnrolmentsPage } from "@/pages/EnrolmentsPage";
import { OnboardingPage } from "@/pages/OnboardingPage";
import { AttendancePage } from "@/pages/AttendancePage";
import { AcademicsPage } from "@/pages/AcademicsPage";
import { AtRiskPage } from "@/pages/AtRiskPage";
import { TicketsPage } from "@/pages/TicketsPage";
import { CommunicationsPage } from "@/pages/CommunicationsPage";
import { CertificationsPage } from "@/pages/CertificationsPage";
import { ReportsPage } from "@/pages/ReportsPage";
import { SettingsPage } from "@/pages/SettingsPage";

function ProtectedLayout() {
  const { user, checked } = useAuth();
  const ready = useDB((s) => s.ready);

  if (!checked || !ready) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading Learner360 workspace…
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <AppShell />;
}

export function App() {
  const restore = useAuth((s) => s.restore);
  const user = useAuth((s) => s.user);
  const init = useDB((s) => s.init);

  useEffect(() => {
    void restore();
    void init();
  }, [restore, init]);

  return (
    <BrowserRouter>
      <Toaster position="top-right" richColors closeButton />
      <Routes>
        <Route path="/login" element={user ? <Navigate to="/" replace /> : <LoginPage />} />
        <Route element={<ProtectedLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="learners" element={<LearnersPage />} />
          <Route path="learners/:id" element={<LearnerProfilePage />} />
          <Route path="enrolments" element={<EnrolmentsPage />} />
          <Route path="onboarding" element={<OnboardingPage />} />
          <Route path="attendance" element={<AttendancePage />} />
          <Route path="academics" element={<AcademicsPage />} />
          <Route path="at-risk" element={<AtRiskPage />} />
          <Route path="tickets" element={<TicketsPage />} />
          <Route path="communications" element={<CommunicationsPage />} />
          <Route path="certifications" element={<CertificationsPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
