-- What the route map and marquee graph on each session card are drawn from,
-- one row per activity (see src/lib/training/trace.ts). Additive: nothing
-- existing changes, and the site renders without maps or graphs until it is
-- applied and filled by the next Strava sync.
--
-- No GPS coordinates are stored. The sync drops the start and end of a route
-- and keeps only its shape, scaled to a unitless box.

create table if not exists training.activity_traces (
  activity_id bigint primary key references training.activities(id) on delete cascade,
  version     int not null,                  -- TRACE_VERSION it was built with
  trace       jsonb not null,                -- { route, graph }, either may be null
  updated_at  timestamptz not null default now()
);

alter table training.activity_traces enable row level security;
-- Intentionally no policies, like the other training tables: service role only.

grant all on training.activity_traces to service_role;
