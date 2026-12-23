-- An optional start time per planned session, for the week calendar on /plan.
-- Null means no time was chosen; the page then shows the session at his usual hour.
alter table training.plan_items add column if not exists start_time time;

notify pgrst, 'reload schema';
