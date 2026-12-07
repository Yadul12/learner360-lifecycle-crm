# Learner360 — Learner Lifecycle & Engagement Management System

**Learner360** is an enterprise education operations CRM designed for Program Managers, Learner Success Coordinators, Academic Operations, and Support teams to manage students across their complete educational lifecycle:

> **Registration → Enrolment → Onboarding → Learning → Assessment → Support → Certification**

Built with a crisp, HubSpot/Salesforce/Notion-inspired CRM interface, Learner360 calculates every KPI, chart, risk classification, and certification eligibility check directly from live operational records.

---

## Core Modules

1. **Learner Intelligence Dashboard (`/`)**
   - 8 compact KPI cards (Registered, Enrolled, Active, Inactive, At-Risk, Onboarding Completion, Open Support Tickets, Certification Eligibility) with one-click drill-down.
   - 5 live Recharts visualizations: Learner Lifecycle Funnel, 8-Week Engagement Trend, Attendance Distribution, Learner Retention by Programme, and Cohort Performance Comparison.
   - Cascading University → Programme → Cohort filters and priority operational queues.
2. **Learner Directory (`/learners`)**
   - Full searchable, sortable, filterable learner table with Saved Views, contextual row menus, bulk actions (assign owner, change status, send message, delete with confirmation), CSV/Excel export, and **Bulk CSV Import with automatic duplicate detection** (matching email, phone number, and name + date of birth).
3. **360° Learner Profile (`/learners/:id`)**
   - Tabbed workspace covering Overview & Risk Classification, 7-Step Onboarding, Session Attendance (inline editing), Assignments & Assessments (inline grading), Engagement Activity Timeline, Support Tickets, Communication Log, and Certification Eligibility & Certificate Preview.
4. **Enrolments & Cohort Allocation (`/enrolments`)**
   - Pending enrolment queue, cohort allocation & transfer workflows, and cohort seat capacity overview.
5. **7-Step Onboarding Workflow (`/onboarding`)**
   - Sequential stage tracking: *Registration → Document Submission → Document Verification → Enrolment Confirmation → Cohort Allocation → Welcome Communication → LMS Access Confirmation* with completion progress, stalled-learner detection, and one-click step completion.
6. **Attendance Management (`/attendance`)**
   - Session-wise roll call (`Present`, `Late`, `Absent`, `Excused`), bulk marking, new session creation, and cumulative attendance summaries that immediately update profiles, risk flags, and dashboards.
7. **Academic Performance (`/academics`)**
   - Cohort assignment/quiz/exam creation, submission status tracking (`Graded`, `Submitted`, `Pending`, `Overdue`, `Missing`), score grading (0–100%), faculty feedback, and learner academic standing.
8. **Transparent Rule-Based At-Risk Engine (`/at-risk`)**
   - Configurable thresholds for **High**, **Medium**, and **Low** risk based on attendance %, inactivity days, declining 14-day engagement, and missing/overdue assignments.
   - Displays exact triggered rules, supporting metrics, recommended next action, and inline follow-up owner assignment (no opaque black-box predictions).
9. **Support Ticket Management (`/tickets`)**
   - End-to-end ticketing across 7 categories (*Academic, LMS access, Faculty concerns, Enrolment, Payment status, Certification, General support*), automatic priority-based SLA deadlines, overdue alerts, escalations, comments, mandatory resolution notes, and full audit history.
10. **Communication Centre (`/communications`)**
    - Editable templates (*Welcome, Attendance warning, Assignment reminder, Inactivity follow-up, Certification notification*) with live `{{variable}}` interpolation, targeted audience sending, and manual interaction logging.
    - Clearly separates **Simulated (Demo)** messages from **Recorded interactions** and **Delivered** live emails.
11. **Certification Management (`/certifications`)**
    - Live eligibility checklist evaluating attendance, assignment completion, average assessment score, onboarding completion, programme duration, and blocking tickets. Supports individual & bulk approval, certificate issuance with sequential certificate numbers, revocation, and printable certificate previews.
12. **Reports & Exports (`/reports`)**
    - 6 live operational reports (*Learner Retention, Attendance, Onboarding, At-Risk Learners, Support Resolution, Certification*) exportable individually as CSV or Excel (`.xlsx`), plus a **6-sheet Executive Excel Workbook** export.
13. **Settings & Policy Engine (`/settings`)**
    - Organisation settings, live-preview Risk thresholds, Certification rules, SLA targets, Institution/Programme/Staff directories, JSON snapshot backup, and one-click demo dataset reset.

---

## Pre-Seeded Demo Dataset

When Supabase environment variables are not configured, Learner360 runs automatically in **Persistent Local Demo Mode** (`localStorage`-backed so all edits survive page reloads), seeded deterministically with:

- **500** learners with realistic variations in engagement, attendance, and assessment performance
- **3** universities, **6** programmes, **12** cohorts
- **30** faculty & operations staff members
- **100** support tickets across all 7 categories
- **1,500** session attendance records
- **1,000** assignment & assessment records

### Demo Login Credentials

- **Email:** `demo@learner360.app`
- **Password:** `Learner360!`
- Or click **"Enter Demo Workspace"** on the sign-in screen.

---

## Technology Stack

- **Frontend:** React 18, TypeScript, Vite 6, React Router v6
- **Styling & UI:** Tailwind CSS, shadcn/ui (Radix UI primitives), Inter typography, Lucide React icons, Sonner toasts
- **Data & Charts:** Zustand state store, Recharts, PapaParse (CSV), SheetJS / `xlsx` (Excel exports), `date-fns`
- **Backend / Auth (Optional):** Supabase (PostgreSQL + Supabase Auth + Row Level Security)
- **Testing & Deployment:** Vitest, Vercel (SPA routing configured in `vercel.json`)

---

## Local Setup

```bash
# 1. Install dependencies
npm install

# 2. Start development server
npm run dev

# 3. Run automated lifecycle & seed tests
npm test

# 4. Run production TypeScript check and Vite build
npm run build
```

---

## Environment Configuration (Optional Supabase Mode)

Copy `.env.example` to `.env.local` and supply your Supabase project credentials:

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

1. Execute [`supabase/schema.sql`](./supabase/schema.sql) in the Supabase SQL Editor to create all tables, indexes, and Row Level Security policies.
2. Create a staff user in Supabase Auth (or sign in using Demo credentials).
3. On first connection to an empty Supabase database, Learner360 automatically seeds the initial dataset and syncs all subsequent mutations to PostgreSQL.
4. Leave `.env` variables unset to run in zero-config **Persistent Local Demo Mode**.
