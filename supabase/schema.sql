-- Learner360 — PostgreSQL / Supabase Schema
-- Run this in your Supabase SQL Editor before enabling Supabase credentials.

create table if not exists universities (
  id text primary key,
  name text not null,
  short_name text not null,
  city text not null
);

create table if not exists programs (
  id text primary key,
  university_id text not null references universities(id) on delete cascade,
  name text not null,
  code text not null,
  duration_weeks integer not null
);

create table if not exists faculty (
  id text primary key,
  name text not null,
  email text not null,
  role text not null,
  university_id text not null references universities(id) on delete cascade,
  department text not null
);

create table if not exists cohorts (
  id text primary key,
  program_id text not null references programs(id) on delete cascade,
  name text not null,
  start_date timestamptz not null,
  end_date timestamptz not null,
  coordinator_id text references faculty(id) on delete set null,
  capacity integer not null default 50
);

create table if not exists learners (
  id text primary key,
  first_name text not null,
  last_name text not null,
  email text not null unique,
  phone text not null,
  date_of_birth timestamptz,
  city text not null default '',
  university_id text not null references universities(id),
  program_id text not null references programs(id),
  cohort_id text references cohorts(id) on delete set null,
  registration_date timestamptz not null,
  enrolment_date timestamptz,
  status text not null default 'Active',
  onboarding jsonb not null default '{}'::jsonb,
  owner_id text references faculty(id) on delete set null,
  certification jsonb not null default '{}'::jsonb,
  tags jsonb not null default '[]'::jsonb,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists sessions (
  id text primary key,
  cohort_id text not null references cohorts(id) on delete cascade,
  number integer not null,
  title text not null,
  date timestamptz not null,
  faculty_id text references faculty(id) on delete set null
);

create table if not exists attendance_records (
  id text primary key,
  learner_id text not null references learners(id) on delete cascade,
  cohort_id text not null references cohorts(id) on delete cascade,
  session_id text not null references sessions(id) on delete cascade,
  date timestamptz not null,
  status text not null,
  marked_by text references faculty(id) on delete set null
);

create table if not exists assignments (
  id text primary key,
  cohort_id text not null references cohorts(id) on delete cascade,
  title text not null,
  type text not null,
  due_date timestamptz not null,
  max_score integer not null default 100
);

create table if not exists assignment_records (
  id text primary key,
  learner_id text not null references learners(id) on delete cascade,
  assignment_id text not null references assignments(id) on delete cascade,
  cohort_id text not null references cohorts(id) on delete cascade,
  status text not null,
  submitted_at timestamptz,
  score numeric,
  feedback text not null default ''
);

create table if not exists activities (
  id text primary key,
  learner_id text not null references learners(id) on delete cascade,
  type text not null,
  date timestamptz not null,
  description text not null,
  actor text not null,
  engagement boolean not null default false
);

create table if not exists tickets (
  id text primary key,
  learner_id text not null references learners(id) on delete cascade,
  category text not null,
  subject text not null,
  description text not null,
  priority text not null,
  owner_id text references faculty(id) on delete set null,
  created_at timestamptz not null,
  due_at timestamptz not null,
  status text not null,
  escalation_level integer not null default 0,
  resolution_notes text not null default '',
  resolved_at timestamptz,
  history jsonb not null default '[]'::jsonb
);

create table if not exists message_templates (
  id text primary key,
  name text not null,
  category text not null,
  channel text not null,
  subject text not null,
  body text not null,
  updated_at timestamptz not null
);

create table if not exists communications (
  id text primary key,
  learner_id text not null references learners(id) on delete cascade,
  channel text not null,
  direction text not null,
  template_id text references message_templates(id) on delete set null,
  subject text not null,
  body text not null,
  sent_at timestamptz not null,
  sent_by text not null,
  mode text not null default 'simulated',
  outcome text
);

create table if not exists saved_views (
  id text primary key,
  name text not null,
  page text not null,
  filters jsonb not null default '{}'::jsonb,
  created_at timestamptz not null
);

create table if not exists app_settings (
  id integer primary key check (id = 1),
  data jsonb not null
);

-- Indexes for common CRM filters
create index if not exists idx_learners_program on learners(program_id);
create index if not exists idx_learners_cohort on learners(cohort_id);
create index if not exists idx_attendance_learner on attendance_records(learner_id);
create index if not exists idx_attendance_session on attendance_records(session_id);
create index if not exists idx_submissions_learner on assignment_records(learner_id);
create index if not exists idx_tickets_learner on tickets(learner_id);
create index if not exists idx_tickets_status on tickets(status);
create index if not exists idx_activities_learner on activities(learner_id);
create index if not exists idx_communications_learner on communications(learner_id);

-- Row Level Security: authenticated staff have full access
alter table universities enable row level security;
alter table programs enable row level security;
alter table faculty enable row level security;
alter table cohorts enable row level security;
alter table learners enable row level security;
alter table sessions enable row level security;
alter table attendance_records enable row level security;
alter table assignments enable row level security;
alter table assignment_records enable row level security;
alter table activities enable row level security;
alter table tickets enable row level security;
alter table message_templates enable row level security;
alter table communications enable row level security;
alter table saved_views enable row level security;
alter table app_settings enable row level security;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'universities','programs','faculty','cohorts','learners','sessions',
    'attendance_records','assignments','assignment_records','activities',
    'tickets','message_templates','communications','saved_views','app_settings'
  ] loop
    execute format('drop policy if exists "authenticated_all" on %I', tbl);
    execute format('create policy "authenticated_all" on %I for all to authenticated using (true) with check (true)', tbl);
  end loop;
end $$;
