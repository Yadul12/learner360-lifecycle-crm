import type { Database } from "@/types";
import { isTicketOverdue, type DerivedIndex } from "@/lib/derive";
import { fullName } from "@/lib/utils";

export interface AppNotification {
  id: string;
  kind: "ticket_overdue" | "ticket_escalated" | "risk_high" | "cert_ready" | "onboarding_stalled";
  title: string;
  detail: string;
  href: string;
  date: string;
  severity: "critical" | "warning" | "info";
}

/** Notifications are derived from live data, so they resolve themselves when the cause is fixed. */
export function buildNotifications(db: Database, idx: DerivedIndex): AppNotification[] {
  const out: AppNotification[] = [];
  const now = idx.now;
  for (const t of db.tickets) {
    const l = idx.learnerById.get(t.learnerId);
    if (isTicketOverdue(t, now)) {
      out.push({
        id: `overdue:${t.id}`,
        kind: "ticket_overdue",
        title: `${t.id} is past its resolution deadline`,
        detail: `${t.priority} · ${t.category} · ${l ? fullName(l) : t.learnerId}`,
        href: `/tickets?open=${t.id}`,
        date: t.dueAt,
        severity: t.priority === "Urgent" || t.priority === "High" ? "critical" : "warning",
      });
    } else if (t.status === "Escalated") {
      out.push({
        id: `esc:${t.id}:${t.escalationLevel}`,
        kind: "ticket_escalated",
        title: `${t.id} escalated (level ${t.escalationLevel})`,
        detail: `${t.subject}`,
        href: `/tickets?open=${t.id}`,
        date: t.history[t.history.length - 1]?.date ?? t.createdAt,
        severity: "warning",
      });
    }
  }
  let highRisk = 0;
  let certReady = 0;
  let stalled = 0;
  for (const l of db.learners) {
    const s = idx.stats.get(l.id)!;
    if (s.risk === "High") highRisk++;
    if (s.certificationStatus === "Eligible") certReady++;
    if (l.status === "Active" && !s.onboardingComplete && now.getTime() - new Date(l.updatedAt).getTime() > 7 * 86400000) stalled++;
  }
  if (highRisk)
    out.push({ id: `risk:${highRisk}`, kind: "risk_high", title: `${highRisk} learners classified as high risk`, detail: "Review reasons and assign follow-up owners", href: "/at-risk?level=High", date: now.toISOString(), severity: "critical" });
  if (certReady)
    out.push({ id: `cert:${certReady}`, kind: "cert_ready", title: `${certReady} learners awaiting certification approval`, detail: "All eligibility conditions met", href: "/certifications?status=Eligible", date: now.toISOString(), severity: "info" });
  if (stalled)
    out.push({ id: `onb:${stalled}`, kind: "onboarding_stalled", title: `${stalled} learners with stalled onboarding`, detail: "No onboarding progress in over 7 days", href: "/onboarding?filter=stalled", date: now.toISOString(), severity: "warning" });
  return out.sort((a, b) => (a.severity === b.severity ? b.date.localeCompare(a.date) : a.severity === "critical" ? -1 : b.severity === "critical" ? 1 : 0));
}
