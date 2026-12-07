import { Badge, type BadgeProps } from "@/components/ui/badge";
import type {
  AttendanceStatus,
  CertificationStatus,
  DeliveryMode,
  EngagementStatus,
  LearnerStatus,
  LifecycleStage,
  RiskLevel,
  TicketPriority,
  TicketStatus,
} from "@/types";
import type { EffectiveSubmissionStatus } from "@/lib/derive";

type Variant = NonNullable<BadgeProps["variant"]>;

export function RiskBadge({ risk }: { risk: RiskLevel }) {
  const map: Record<RiskLevel, Variant> = { High: "danger", Medium: "warning", Low: "success", "Not assessed": "secondary" };
  return (
    <Badge variant={map[risk]}>
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          risk === "High" ? "bg-red-500" : risk === "Medium" ? "bg-amber-500" : risk === "Low" ? "bg-emerald-500" : "bg-slate-400"
        }`}
      />
      {risk}
    </Badge>
  );
}

export function EngagementBadge({ status }: { status: EngagementStatus }) {
  const map: Record<EngagementStatus, Variant> = {
    Active: "success",
    "Low engagement": "warning",
    Inactive: "danger",
    "No activity": "secondary",
  };
  return <Badge variant={map[status]}>{status}</Badge>;
}

export function CertBadge({ status }: { status: CertificationStatus }) {
  const map: Record<CertificationStatus, Variant> = {
    Issued: "success",
    Approved: "purple",
    Eligible: "default",
    "In progress": "secondary",
    "Not eligible": "outline",
  };
  return <Badge variant={map[status]}>{status}</Badge>;
}

export function StageBadge({ stage }: { stage: LifecycleStage }) {
  const map: Record<LifecycleStage, Variant> = {
    Registered: "secondary",
    Onboarding: "warning",
    Enrolled: "default",
    Learning: "default",
    Assessment: "purple",
    "Certification ready": "success",
    Certified: "success",
    Deferred: "warning",
    Withdrawn: "danger",
  };
  return <Badge variant={map[stage]}>{stage}</Badge>;
}

export function LearnerStatusBadge({ status }: { status: LearnerStatus }) {
  const map: Record<LearnerStatus, Variant> = { Active: "success", Deferred: "warning", Withdrawn: "danger" };
  return <Badge variant={map[status]}>{status}</Badge>;
}

export function TicketStatusBadge({ status }: { status: TicketStatus }) {
  const map: Record<TicketStatus, Variant> = {
    Open: "default",
    "In Progress": "warning",
    Escalated: "danger",
    Resolved: "success",
    Closed: "secondary",
  };
  return <Badge variant={map[status]}>{status}</Badge>;
}

export function PriorityBadge({ priority }: { priority: TicketPriority }) {
  const map: Record<TicketPriority, Variant> = {
    Urgent: "danger",
    High: "warning",
    Medium: "default",
    Low: "secondary",
  };
  return <Badge variant={map[priority]}>{priority}</Badge>;
}

export function AttendanceBadge({ status }: { status: AttendanceStatus }) {
  const map: Record<AttendanceStatus, Variant> = {
    Present: "success",
    Late: "warning",
    Absent: "danger",
    Excused: "secondary",
  };
  return <Badge variant={map[status]}>{status}</Badge>;
}

export function SubmissionBadge({ status }: { status: EffectiveSubmissionStatus }) {
  const map: Record<EffectiveSubmissionStatus, Variant> = {
    Graded: "success",
    Submitted: "default",
    Pending: "secondary",
    Overdue: "warning",
    Missing: "danger",
  };
  return <Badge variant={map[status]}>{status}</Badge>;
}

export function DeliveryBadge({ mode }: { mode: DeliveryMode }) {
  if (mode === "simulated") return <Badge variant="warning">Simulated (Demo)</Badge>;
  if (mode === "recorded") return <Badge variant="secondary">Recorded interaction</Badge>;
  return <Badge variant="success">Delivered</Badge>;
}
