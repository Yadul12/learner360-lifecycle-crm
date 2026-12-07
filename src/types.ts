// ─────────────────────────────────────────────────────────────────────────────
// Learner360 domain model
// All persisted entities live in the `Database` shape below. Every metric shown
// in the UI is derived from these records (see src/lib/derive.ts).
// ─────────────────────────────────────────────────────────────────────────────

export type ID = string;
export type ISODate = string; // ISO-8601 string

export interface University {
  id: ID;
  name: string;
  shortName: string;
  city: string;
}

export interface Program {
  id: ID;
  universityId: ID;
  name: string;
  code: string;
  durationWeeks: number;
}

export interface Cohort {
  id: ID;
  programId: ID;
  name: string;
  startDate: ISODate;
  endDate: ISODate;
  coordinatorId: ID;
  capacity: number;
}

export type StaffRole = "Program Manager" | "Faculty" | "Support Officer" | "Learner Success Coordinator";

export interface Faculty {
  id: ID;
  name: string;
  email: string;
  role: StaffRole;
  universityId: ID;
  department: string;
}

export const ONBOARDING_STEPS = [
  { key: "registration", label: "Registration", short: "Registered" },
  { key: "documentSubmission", label: "Document submission", short: "Docs submitted" },
  { key: "documentVerification", label: "Document verification", short: "Docs verified" },
  { key: "enrolmentConfirmation", label: "Enrolment confirmation", short: "Enrolled" },
  { key: "cohortAllocation", label: "Cohort allocation", short: "Cohort allocated" },
  { key: "welcomeCommunication", label: "Welcome communication", short: "Welcomed" },
  { key: "lmsAccess", label: "LMS access confirmation", short: "LMS access" },
] as const;

export type OnboardingStepKey = (typeof ONBOARDING_STEPS)[number]["key"];
export type OnboardingState = Record<OnboardingStepKey, ISODate | null>;

export type LearnerStatus = "Active" | "Deferred" | "Withdrawn";

export interface CertificationRecord {
  approvedAt: ISODate | null;
  approvedBy: ID | null;
  issuedAt: ISODate | null;
  certificateNo: string | null;
  notes?: string;
}

export interface Learner {
  id: ID; // e.g. L-10001
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  dateOfBirth: ISODate | null;
  city: string;
  universityId: ID;
  programId: ID;
  cohortId: ID | null;
  registrationDate: ISODate;
  enrolmentDate: ISODate | null;
  status: LearnerStatus;
  onboarding: OnboardingState;
  ownerId: ID | null; // follow-up owner (Learner Success Coordinator / Faculty)
  certification: CertificationRecord;
  tags: string[];
  notes: string;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface Session {
  id: ID;
  cohortId: ID;
  number: number;
  title: string;
  date: ISODate;
  facultyId: ID;
}

export type AttendanceStatus = "Present" | "Late" | "Absent" | "Excused";

export interface AttendanceRecord {
  id: ID;
  learnerId: ID;
  cohortId: ID;
  sessionId: ID;
  date: ISODate;
  status: AttendanceStatus;
  markedBy: ID | null;
}

export type AssessmentType = "Assignment" | "Quiz" | "Exam";

export interface AssignmentDef {
  id: ID;
  cohortId: ID;
  title: string;
  type: AssessmentType;
  dueDate: ISODate;
  maxScore: number;
}

/** Stored status. "Overdue" and "Missing" are derived from Pending + due date (see derive.ts). */
export type SubmissionStatus = "Pending" | "Submitted" | "Graded" | "Missing";

export interface AssignmentRecord {
  id: ID;
  learnerId: ID;
  assignmentId: ID;
  cohortId: ID;
  status: SubmissionStatus;
  submittedAt: ISODate | null;
  score: number | null; // percentage 0-100
  feedback: string;
}

export type ActivityType =
  | "lms_login"
  | "lms_session"
  | "submission"
  | "attendance"
  | "ticket"
  | "communication"
  | "note"
  | "status_change"
  | "onboarding"
  | "certification";

export interface Activity {
  id: ID;
  learnerId: ID;
  type: ActivityType;
  date: ISODate;
  description: string;
  actor: string;
  /** learner-initiated activity counts towards engagement; staff actions do not */
  engagement: boolean;
}

export const TICKET_CATEGORIES = [
  "Academic",
  "LMS access",
  "Faculty concerns",
  "Enrolment",
  "Payment status",
  "Certification",
  "General support",
] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export const TICKET_PRIORITIES = ["Low", "Medium", "High", "Urgent"] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const TICKET_STATUSES = ["Open", "In Progress", "Escalated", "Resolved", "Closed"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export interface TicketHistoryEntry {
  date: ISODate;
  action: string;
  by: string;
  note?: string;
}

export interface Ticket {
  id: ID; // TCK-1001
  learnerId: ID;
  category: TicketCategory;
  subject: string;
  description: string;
  priority: TicketPriority;
  ownerId: ID | null;
  createdAt: ISODate;
  dueAt: ISODate;
  status: TicketStatus;
  escalationLevel: number;
  resolutionNotes: string;
  resolvedAt: ISODate | null;
  history: TicketHistoryEntry[];
}

export type TemplateCategory =
  | "Welcome"
  | "Attendance warning"
  | "Assignment reminder"
  | "Inactivity follow-up"
  | "Certification notification"
  | "Custom";

export interface MessageTemplate {
  id: ID;
  name: string;
  category: TemplateCategory;
  channel: CommunicationChannel;
  subject: string;
  body: string; // supports {{firstName}}, {{program}}, {{cohort}}, {{attendance}}, {{owner}}, ...
  updatedAt: ISODate;
}

export type CommunicationChannel = "Email" | "SMS" | "WhatsApp" | "Phone call" | "Meeting";

/**
 * simulated  – prepared & "sent" in demo mode; NOT delivered to a real inbox
 * recorded   – a manual interaction logged by staff (call, meeting, external email)
 * delivered  – sent through a real provider (only possible when a provider is configured)
 */
export type DeliveryMode = "simulated" | "recorded" | "delivered";

export interface Communication {
  id: ID;
  learnerId: ID;
  channel: CommunicationChannel;
  direction: "Outbound" | "Inbound";
  templateId: ID | null;
  subject: string;
  body: string;
  sentAt: ISODate;
  sentBy: string;
  mode: DeliveryMode;
  outcome?: string;
}

export interface SavedView {
  id: ID;
  name: string;
  page: string;
  filters: Record<string, string>;
  createdAt: ISODate;
}

export interface RiskSettings {
  highAttendanceBelow: number; // %  (High if attendance < this)
  mediumAttendanceBelow: number; // % (Medium if attendance < this)
  inactivityDaysHigh: number; // days without learner activity -> High
  missingAssignmentsHigh: number; // count of missing assignments -> High
  overdueAssignmentsMedium: number; // count of overdue assignments -> Medium
  decliningEngagementPct: number; // recent 14d activity below X% of previous 14d -> Medium
  minSessionsForAttendance: number; // minimum recorded sessions before attendance rules apply
}

export interface CertificationSettings {
  minAttendance: number; // %
  minAssignmentCompletion: number; // %
  minAverageScore: number; // %
  requireOnboardingComplete: boolean;
  requireNoOpenBlockingTickets: boolean; // payment / certification tickets
  requireCohortCompleted: boolean; // cohort end date reached
}

export interface SlaSettings {
  Low: number; // hours
  Medium: number;
  High: number;
  Urgent: number;
}

export interface AppSettings {
  organisationName: string;
  risk: RiskSettings;
  certification: CertificationSettings;
  sla: SlaSettings;
}

export interface Database {
  version: number;
  seededAt: ISODate;
  universities: University[];
  programs: Program[];
  cohorts: Cohort[];
  faculty: Faculty[];
  learners: Learner[];
  sessions: Session[];
  attendance: AttendanceRecord[];
  assignments: AssignmentDef[];
  submissions: AssignmentRecord[];
  activities: Activity[];
  tickets: Ticket[];
  templates: MessageTemplate[];
  communications: Communication[];
  savedViews: SavedView[];
  settings: AppSettings;
  readNotifications: ID[];
}

export type CollectionKey = Exclude<keyof Database, "version" | "seededAt" | "settings" | "readNotifications">;

// ── Derived types ─────────────────────────────────────────────────────────────

export type RiskLevel = "High" | "Medium" | "Low" | "Not assessed";
export type EngagementStatus = "Active" | "Low engagement" | "Inactive" | "No activity";
export type LifecycleStage =
  | "Registered"
  | "Onboarding"
  | "Enrolled"
  | "Learning"
  | "Assessment"
  | "Certification ready"
  | "Certified"
  | "Withdrawn"
  | "Deferred";

export interface RiskReason {
  rule: string;
  level: "High" | "Medium";
  detail: string;
}

export interface CertificationCondition {
  key: string;
  label: string;
  met: boolean;
  detail: string;
}

export type CertificationStatus = "Not eligible" | "In progress" | "Eligible" | "Approved" | "Issued";

export interface LearnerStats {
  learnerId: ID;
  sessionsRecorded: number;
  sessionsAttended: number;
  attendancePct: number | null;
  assignmentsTotal: number;
  assignmentsCompleted: number;
  assignmentsDue: number;
  assignmentCompletionPct: number | null;
  missingCount: number;
  overdueCount: number;
  pendingCount: number;
  averageScore: number | null;
  examAverage: number | null;
  lastActivity: ISODate | null;
  daysInactive: number | null;
  recentActivityCount: number; // last 14 days
  priorActivityCount: number; // 15-28 days ago
  engagementStatus: EngagementStatus;
  engagementScore: number; // 0-100, transparent formula
  onboardingCompleted: number;
  onboardingPct: number;
  onboardingComplete: boolean;
  enrolled: boolean;
  openTickets: number;
  overdueTickets: number;
  risk: RiskLevel;
  riskReasons: RiskReason[];
  recommendedAction: string;
  stage: LifecycleStage;
  certificationConditions: CertificationCondition[];
  certificationEligible: boolean;
  certificationStatus: CertificationStatus;
}
