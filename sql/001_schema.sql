-- Skema "Project Memory" untuk SaaS UMKM
-- Semua tabel berada di schema umkm agar tidak bentrok dengan tabel n8n.

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

create schema if not exists umkm;

create table if not exists umkm.projects (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  vision text,
  stack jsonb not null default '{}'::jsonb,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists umkm.phases (
  id bigserial primary key,
  project_id uuid not null references umkm.projects(id) on delete cascade,
  seq integer not null,
  title text not null,
  goal text,
  status text not null default 'planned'
    check (status in ('planned', 'active', 'done', 'blocked', 'paused')),
  progress integer not null default 0 check (progress between 0 and 100),
  starts_on date,
  ends_on date,
  unique (project_id, seq)
);

create table if not exists umkm.tasks (
  id bigserial primary key,
  project_id uuid not null references umkm.projects(id) on delete cascade,
  phase_id bigint references umkm.phases(id) on delete set null,
  key text not null,
  title text not null,
  description text,
  type text not null default 'feature'
    check (type in ('feature', 'bug', 'chore', 'research', 'docs', 'test', 'spike')),
  priority integer not null default 3 check (priority between 1 and 5),
  status text not null default 'backlog'
    check (status in ('backlog', 'ready', 'in_progress', 'review', 'done', 'blocked', 'cancelled')),
  estimate_hours numeric(6, 2),
  assignee text,
  acceptance_criteria jsonb not null default '[]'::jsonb,
  result jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, key)
);

create index if not exists tasks_status_idx on umkm.tasks (project_id, status, priority);
create index if not exists tasks_phase_idx on umkm.tasks (phase_id);

create table if not exists umkm.memories (
  id bigserial primary key,
  project_id uuid not null references umkm.projects(id) on delete cascade,
  task_id bigint references umkm.tasks(id) on delete set null,
  kind text not null,
  title text,
  content text not null,
  tags text[] not null default '{}'::text[],
  source text,
  metadata jsonb not null default '{}'::jsonb,
  tsv tsvector generated always as
    (to_tsvector('simple', coalesce(title, '') || ' ' || content)) stored,
  created_at timestamptz not null default now()
);

create index if not exists memories_tsv_idx on umkm.memories using gin (tsv);
create index if not exists memories_tags_idx on umkm.memories using gin (tags);
create index if not exists memories_recent_idx on umkm.memories (project_id, created_at desc);

create table if not exists umkm.documents (
  id bigserial primary key,
  project_id uuid not null references umkm.projects(id) on delete cascade,
  path text not null,
  title text,
  content text not null,
  hash text,
  updated_at timestamptz not null default now(),
  unique (project_id, path)
);

create table if not exists umkm.events (
  id bigserial primary key,
  project_id uuid references umkm.projects(id) on delete cascade,
  type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists events_recent_idx on umkm.events (project_id, created_at desc);

create sequence if not exists umkm.task_key_seq start 1000;

create or replace view umkm.v_progress as
select
  p.slug,
  ph.seq,
  ph.title,
  ph.status,
  ph.progress,
  count(t.id) as tasks_total,
  count(t.id) filter (where t.status = 'done') as tasks_done,
  count(t.id) filter (where t.status = 'blocked') as tasks_blocked
from umkm.projects p
join umkm.phases ph on ph.project_id = p.id
left join umkm.tasks t on t.phase_id = ph.id
group by p.slug, ph.seq, ph.title, ph.status, ph.progress
order by ph.seq;
