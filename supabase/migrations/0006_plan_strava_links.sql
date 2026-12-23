-- Filippo's own say over which Strava activities belong to a planned session
-- (docs/PLAN.md, "Strava links"). Both empty means the match is automatic.
alter table training.plan_items
  -- Activities he picked. When there are any, they are the session's links.
  add column if not exists strava_picked text[] not null default '{}',
  -- Activities he took off, which automatic matching must not bring back.
  add column if not exists strava_removed text[] not null default '{}';

notify pgrst, 'reload schema';
