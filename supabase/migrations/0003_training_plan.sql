-- The private training plan behind /plan (docs/PLAN.md), in the `training` schema.
-- Replaces the unused training.plan_sessions from 0002, which is left alone.
--
-- Everything here is private: RLS is on with no policies, so the anon and
-- authenticated roles see nothing. Only the server's service role reads it,
-- after checking the admin session or the MCP token.
--
-- Who changed what is recorded by trigger, not by the app, so no write path
-- can forget it. Writers set updated_by ('Filippo', 'Claude') and updated_via
-- ('app', 'mcp', 'import'); imports are not logged. Rows are never deleted by
-- the app: deleted_at hides them, so a removal can be undone.

create table if not exists training.plan_blocks (
  id          text primary key,
  name        text not null,
  start_week  int  not null check (start_week between 1 and 22),
  end_week    int  not null check (end_week between 1 and 22),
  focus       text,
  key_sessions text,
  version     int not null default 1,
  updated_at  timestamptz not null default now(),
  updated_by  text not null,
  updated_via text not null,
  deleted_at  timestamptz,
  check (end_week >= start_week)
);

create table if not exists training.plan_weeks (
  week        int primary key check (week between 1 and 22),
  focus       text not null default '',
  recovery    boolean not null default false,
  notes       text,
  version     int not null default 1,
  updated_at  timestamptz not null default now(),
  updated_by  text not null,
  updated_via text not null
);

create table if not exists training.plan_items (
  id          text primary key default gen_random_uuid()::text,
  date        date not null,
  position    int not null default 0,        -- order within the day
  sport       text not null check (sport in ('swim', 'bike', 'run', 'strength')),
  title       text not null,
  details     text,                          -- the main set, in full
  distance_m  numeric check (distance_m >= 0),
  minutes     numeric check (minutes >= 0),  -- planned time
  intensity   text not null default 'easy' check (intensity in ('easy', 'quality', 'race')),
  rpe         text,
  target      text,                          -- pace or power, e.g. "4:00-4:10/km"
  status      text check (status in ('done', 'skipped')), -- null: go by Strava
  actual_distance_m numeric check (actual_distance_m >= 0), -- only when Strava got it wrong
  actual_minutes    numeric check (actual_minutes >= 0),
  version     int not null default 1,
  updated_at  timestamptz not null default now(),
  updated_by  text not null,
  updated_via text not null,
  deleted_at  timestamptz
);
create index if not exists plan_items_date_idx on training.plan_items (date, position);

create table if not exists training.plan_notes (
  id          text primary key default gen_random_uuid()::text,
  date        date not null,
  kind        text not null default 'note' check (kind in ('briefing', 'note', 'felt')),
  body        text not null,
  version     int not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  text not null,
  updated_via text not null,
  deleted_at  timestamptz
);
create index if not exists plan_notes_date_idx on training.plan_notes (date);

-- Test results the projections start from. The newest per kind is in force.
create table if not exists training.plan_benchmarks (
  id          text primary key default gen_random_uuid()::text,
  date        date not null,
  kind        text not null check (kind in ('ftp_w', 'run_5k_sec', 'swim_100_sec')),
  value       numeric not null check (value > 0),
  note        text,
  version     int not null default 1,
  updated_at  timestamptz not null default now(),
  updated_by  text not null,
  updated_via text not null,
  deleted_at  timestamptz
);

create table if not exists training.plan_settings (
  key         text primary key,
  value       jsonb not null,
  version     int not null default 1,
  updated_at  timestamptz not null default now(),
  updated_by  text not null,
  updated_via text not null
);

create table if not exists training.plan_changes (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  changed_by  text not null,
  via         text not null,
  entity      text not null,                 -- item, week, block, note, benchmark, setting
  entity_id   text not null,
  action      text not null check (action in ('added', 'edited', 'removed', 'restored')),
  before      jsonb,
  after       jsonb
);
create index if not exists plan_changes_at_idx on training.plan_changes (at desc);

create or replace function training.plan_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.version := old.version + 1;
  end if;
  new.updated_at := now();
  return new;
end $$;

create or replace function training.plan_log() returns trigger
language plpgsql set search_path = '' as $$
declare
  meta text[] := array['version', 'updated_at', 'updated_by', 'updated_via', 'created_at'];
  a jsonb := to_jsonb(new) - meta;
  b jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) - meta end;
  act text;
begin
  if new.updated_via = 'import' or a is not distinct from b then
    return null;
  end if;
  if b is null then act := 'added';
  elsif a->>'deleted_at' is not null and b->>'deleted_at' is null then act := 'removed';
  elsif a->>'deleted_at' is null and b->>'deleted_at' is not null then act := 'restored';
  else act := 'edited';
  end if;
  insert into training.plan_changes (changed_by, via, entity, entity_id, action, before, after)
  values (new.updated_by, new.updated_via, tg_argv[0], a->>tg_argv[1], act, b, a);
  return null;
end $$;

do $$
declare
  t record;
begin
  for t in select * from (values
    ('plan_items', 'item', 'id'), ('plan_weeks', 'week', 'week'), ('plan_blocks', 'block', 'id'),
    ('plan_notes', 'note', 'id'), ('plan_benchmarks', 'benchmark', 'id'), ('plan_settings', 'setting', 'key')
  ) as v(tbl, entity, key) loop
    execute format('drop trigger if exists plan_touch on training.%I', t.tbl);
    execute format('create trigger plan_touch before insert or update on training.%I for each row execute function training.plan_touch()', t.tbl);
    execute format('drop trigger if exists plan_log on training.%I', t.tbl);
    execute format('create trigger plan_log after insert or update on training.%I for each row execute function training.plan_log(%L, %L)', t.tbl, t.entity, t.key);
  end loop;
end $$;

alter table training.plan_blocks     enable row level security;
alter table training.plan_weeks      enable row level security;
alter table training.plan_items      enable row level security;
alter table training.plan_notes      enable row level security;
alter table training.plan_benchmarks enable row level security;
alter table training.plan_settings   enable row level security;
alter table training.plan_changes    enable row level security;

grant all on training.plan_blocks, training.plan_weeks, training.plan_items, training.plan_notes,
  training.plan_benchmarks, training.plan_settings, training.plan_changes to service_role;
revoke all on function training.plan_touch(), training.plan_log() from public;
