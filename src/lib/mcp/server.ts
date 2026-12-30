import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { GUIDE, GUIDE_POINTER } from "./guide";
import { getFundraisingSummary, getOverview } from "./overview";
import { deleteActivityTool, listActivitiesTool, logActivities, resyncStrava, updateActivityTool } from "./activity-tools";
import { addPhoto, removePhoto, updatePhoto } from "./photo-tools";
import {
  addPlanSessions,
  addTestResult,
  getFilippoScore,
  getPlan,
  getPlanOverview,
  listPlanChanges,
  planTool,
  postPlanNote,
  removePlanNote,
  removePlanSession,
  scalePlanWeeks,
  updatePlanBlock,
  updatePlanSession,
  updatePlanSettings,
  updatePlanWeek,
} from "./plan-tools";
import { McpToolError } from "./validate";

/**
 * Tool registry for the MCP endpoint (src/app/api/mcp/route.ts). Each tool
 * is a thin zod schema plus a call into src/lib/mcp/*; the descriptions are
 * written for the LLMs that call them (Claude and the owner's Grok bot), so
 * they say what the tool does, when to prefer it, and what it will not do.
 * How the tools work together is in guide.ts, served by get_guide.
 * See docs/MCP.md for the human version.
 */

export const SERVER_INFO = { name: "race-against-heart-disease", version: "1.0.0" };

export const SERVER_INSTRUCTIONS = [
  "Training backend for Filippo Fonseca, preparing for IRONMAN 70.3 Texas on 2027-04-04. The site tracks only him. It has two halves: the public log of what he did, from day 1 (2026-11-02) to race day, and his private training plan, which only he and this server can see.",
  "Call get_overview first in every conversation: it returns today's date in America/New_York, today's day number in the training window, days to race, and totals by sport. For anything about the plan, call get_plan_overview as well and use the today it returns, because the plan has its own time zone.",
  "Call get_guide once before your first change: it says which tool to use for each common job (moving a session, an unrecorded workout, the evening briefing, a test) and how to read the results.",
  "Dates are always YYYY-MM-DD.",
  "Strava is the single source of truth for activities: log_activities and update_activity write to Filippo's Strava and the site mirrors it. Recorded workouts arrive on their own (resync_strava forces it), so use log_activities only for sessions that were never recorded.",
  "The plan tools (get_plan_overview, get_plan, add_plan_sessions, update_plan_session, and so on) read and edit the private plan at /plan. He edits it there too, so read it fresh before you answer or change anything, and call list_plan_changes with made_in app to see what he changed himself. The plan never writes to Strava. A session counts as done when a Strava activity is linked to it, which happens by day and sport unless he picks the activities himself or asks you to overrule it. Pass your own name as by on every plan write.",
  "Never put anything from the plan, its notes or his tests anywhere public, including Strava names, descriptions and photo captions, unless he asks.",
  "Activities cannot be deleted through Strava's API: deletion happens in the Strava app, and the site follows automatically. Uploaded photos live only on this server.",
].join(" ");

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

function ok(data: unknown): ToolResult {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}

function fail(err: unknown): ToolResult {
  let message: string;
  if (err instanceof McpToolError) {
    message = err.message;
  } else {
    // Supabase errors are plain objects with a message; never echo stacks.
    const detail = err instanceof Error ? err.message : typeof err === "object" && err && "message" in err ? String((err as { message: unknown }).message) : String(err);
    console.error("[mcp] tool failed:", detail);
    message = `Internal error: ${detail}`;
  }
  return { content: [{ type: "text", text: message }], isError: true };
}

/** Wrap a tool body so every outcome is a well-formed MCP result. */
function run<A>(fn: (args: A) => Promise<unknown>) {
  return async (args: A): Promise<ToolResult> => {
    try {
      return ok(await fn(args));
    } catch (err) {
      return fail(err);
    }
  };
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const DESTRUCTIVE = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false } as const;

/* ------------------------------------------------------------------ */
/* Shared argument schemas                                              */
/* ------------------------------------------------------------------ */

const date = (what: string) =>
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.")
    .describe(`${what} (YYYY-MM-DD).`);


const sport = z
  .enum(["swim", "bike", "run", "strength"])
  .describe("Sport bucket: swim, bike (indoor rides included), run, or strength (shown as LIFT on the site; covers HIIT, weights and anything that is not swim, bike or run).");

export function registerTools(server: McpServer): void {
  // The tool list never changes at runtime, and a stateless serverless
  // instance could not push a change anyway. Advertising listChanged made
  // clients hold a subscriptions/listen stream open on every connection, so
  // each one ran this function to its 60 s limit and reconnected, around the
  // clock. With it off, a listen request is acknowledged and closed at once.
  server.server.registerCapabilities({ tools: { listChanged: false } });

  server.registerTool(
    "get_overview",
    {
      title: "Overview",
      description:
        "Start here. Returns today's date in America/New_York (use it to resolve words like today, yesterday, Thursday), race date and days to go, the training window (day 1 is 2026-11-02, race day 2027-04-04: today's day_number, total_days, days_to_race and a status line), the athlete (Filippo) and whether Strava is linked, and the activity count, last activity date and totals since day 1 by sport bucket (swim, bike, run, strength shown as LIFT: sessions, hours, km). Covers what he did, not the plan: for that, call get_plan_overview. Takes no arguments.",
      inputSchema: z.object({}),
      annotations: READ_ONLY,
    },
    run(async () => ({ ...(await getOverview()), guide: GUIDE_POINTER })),
  );

  server.registerTool(
    "get_guide",
    {
      title: "How to use this server",
      description:
        "The operating guide for agents: which tool to use for each common job (today's session, moving or skipping one, a lighter week, an unrecorded workout, the evening briefing, a test result, undoing), how to read the plan's states and numbers, and the rules for writing and privacy. Read it once per conversation before your first change. Holds no training data. Takes no arguments.",
      inputSchema: z.object({}),
      annotations: READ_ONLY,
    },
    run(async () => GUIDE),
  );

  server.registerTool(
    "get_fundraising",
    {
      title: "Fundraising",
      description:
        "Live fundraising total for the Race Against Heart Disease page (IRONMAN Foundation DonorDrive): raised, goal, percent, donor count and the donate link. live=false means the numbers are placeholders. Takes no arguments.",
      inputSchema: z.object({}),
      annotations: { ...READ_ONLY, openWorldHint: true },
    },
    run(async () => getFundraisingSummary()),
  );

  /* ---------------------------------------------------------------- */
  /* Activities                                                         */
  /* ---------------------------------------------------------------- */

  server.registerTool(
    "list_activities",
    {
      title: "List completed activities",
      description:
        "What Filippo actually did between from and to (inclusive, at most 200 days), newest first, as mirrored from Strava. Each has id (the Strava activity id), sport (bucket), sport_label, sport_type, name, date, start_local, moving_time_min, elapsed_time_min, distance_km, elevation_m, avg_hr, max_hr, avg_watts, effort, description, photos and strava_url. Each photo has id, position, source (strava: synced from the Strava app, read-only here; mcp: added through add_photo, editable), editable, url, caption, width and height. Use it before logging to avoid duplicates and to find ids for update_activity, delete_activity, add_photo, update_photo and remove_photo.",
      inputSchema: z.object({
        from: date("First day"),
        to: date("Last day, inclusive"),
      }),
      annotations: READ_ONLY,
    },
    run(async (args) => listActivitiesTool(args)),
  );

  server.registerTool(
    "log_activities",
    {
      title: "Log unrecorded sessions to Strava",
      description:
        "Create completed sessions that were never recorded (a gym session without a watch, a pool swim not recorded, a class) as manual activities on Filippo's Strava; the site shows them immediately. Do not use it for anything already on Strava: check list_activities first, and if the athlete just finished a recorded workout, wait for Strava or call resync_strava. duration_min is required; pass only numbers the athlete actually said, never estimates. Strava manual activities hold name, sport type, start, duration, distance and description only (no heart rate, power or elevation). Dates cannot be in the future. A same-day, same-sport activity already on file blocks the call unless allow_duplicates is true, because Strava activities can only be deleted in the Strava app. Sessions are created one by one; if Strava's rate limit is close or a call fails, it stops and lists what was not logged. Returns the new Strava ids.",
      inputSchema: z.object({
        activities: z
          .array(
            z.object({
              sport,
              sport_type: z.string().max(40).nullish().describe("Optional exact Strava sport type, overriding the bucket default (swim Swim, bike Ride, run Run, strength HighIntensityIntervalTraining), e.g. WeightTraining or Crossfit for strength, VirtualRide for Zwift, TrailRun."),
              date: date("Day it happened, in America/New_York"),
              start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM, 24 hour.").nullish().describe("Local start time HH:MM (24 hour). Omit if unknown (sent as 12:00)."),
              name: z.string().max(120).nullish().describe('Title, e.g. "Masters swim" or "Leg day". Defaults to the sport.'),
              description: z.string().max(4000).nullish().describe("Notes in the athlete's words: the main set, how it felt. Put heart rate or power here if the athlete mentions them."),
              duration_min: z.number().positive().max(1440).describe("How long the session took, in minutes (required)."),
              distance_km: z.number().min(0).max(1000).nullish().describe("Distance in km (swims too: 2 means 2000 m). Optional; for bike sessions time matters more, so leave it out unless the athlete gave it."),
              trainer: z.boolean().nullish().describe("true for an indoor trainer (bike) or treadmill (run) session; an indoor ride stays in the bike bucket."),
              commute: z.boolean().nullish().describe("true if it was a commute."),
            }),
          )
          .min(1)
          .max(25),
        allow_duplicates: z.boolean().optional().describe("true logs even when there is already a same-sport activity that day. Only after the athlete confirms it is a separate session."),
      }),
      annotations: { ...WRITE, idempotentHint: false, openWorldHint: true },
    },
    run(async (args) => logActivities(args)),
  );

  server.registerTool(
    "update_activity",
    {
      title: "Edit an activity",
      description:
        "Edit one activity on Strava, then refresh it on the site. Strava's API only lets these change: name, description, sport (or an exact sport_type), trainer, commute and hide_from_home. Date, time, duration, distance, heart rate and power cannot be edited through the API; for those, tell the athlete to edit the activity in the Strava app (the site follows automatically). Only the fields you pass change; null or an empty string clears description. Also takes a Strava id from before day 1 (2026-11-02): that one changes on Strava only and never shows on the site, and needs an exact sport_type instead of sport. To make the same change on several activities, give up to 50 ids separated by commas; then only sport_type, trainer, commute and hide_from_home can change, and it returns updated_ids, failed and not_attempted (it stops before Strava's rate limit or when out of time; send those again).",
      inputSchema: z.object({
        id: z.union([z.string().max(1000), z.number()]).describe("Activity id from list_activities, or up to 50 ids separated by commas."),
        fields: z
          .object({
            name: z.string().max(120).nullish(),
            description: z.string().max(4000).nullish(),
            sport: sport.nullish().describe("New sport bucket; sends that bucket's default Strava sport type. Ignored if the activity is already in that bucket."),
            sport_type: z.string().max(40).nullish().describe("Exact Strava sport type, e.g. WeightTraining, VirtualRide, TrailRun. Takes priority over sport."),
            trainer: z.boolean().nullish().describe("Indoor trainer or treadmill session."),
            commute: z.boolean().nullish(),
            hide_from_home: z.boolean().nullish().describe("true mutes it from Strava home feeds."),
          })
          .describe("Only the fields to change."),
      }),
      annotations: { ...WRITE, openWorldHint: true },
    },
    run(async (args) => updateActivityTool(args)),
  );

  server.registerTool(
    "delete_activity",
    {
      title: "How to delete an activity",
      description:
        "Does not delete anything. Strava's API cannot delete activities, so this returns the activity, its Strava link and step-by-step instructions to delete it in the Strava app or website. Relay those to the athlete. Once they delete it on Strava, the site removes it (and any photos uploaded to it) automatically.",
      inputSchema: z.object({
        id: z.union([z.string(), z.number()]).describe("Activity id from list_activities."),
      }),
      annotations: READ_ONLY,
    },
    run(async (args) => deleteActivityTool(args)),
  );

  server.registerTool(
    "resync_strava",
    {
      title: "Pull new activities from Strava",
      description:
        "Fetch activities from Strava now instead of waiting for the webhook or the daily cron. Use it when the athlete says a Strava workout is missing. budget caps how many activities get the full detail and photo fetch (default 20, max 40); the rest are stored as summaries and detailed on the next run. Returns counts and errors.",
      inputSchema: z.object({
        since: date("Only activities on or after this day; default 2026-11-02").optional(),
        budget: z.number().int().min(0).max(40).optional().describe("Detail fetches, default 20."),
      }),
      annotations: { ...WRITE, openWorldHint: true },
    },
    run(async (args) => resyncStrava(args)),
  );

  /* ---------------------------------------------------------------- */
  /* Photos                                                             */
  /* ---------------------------------------------------------------- */

  server.registerTool(
    "add_photo",
    {
      title: "Add a photo to an activity",
      description:
        "Add a session photo to a Strava activity. It shows on the website next to the activity, together with the photos added in the Strava app; it does NOT appear inside the Strava app (Strava's API cannot upload photos). Give the image as image_url (a URL this server can download, such as a Telegram file URL from getFile) or as image_base64 (raw base64 or a data: URL). JPEG, PNG, WebP or HEIC, at most 15 MB; prefer JPEG. Target the activity with activity_id (the Strava id from list_activities), or with date (optionally plus sport) to use the only matching activity that day. If zero or several activities match, nothing is stored: the result has attached false, a reason, and the candidates; ask which one (or log/resync the session first) and call again with activity_id.",
      inputSchema: z.object({
        activity_id: z.union([z.string(), z.number()]).nullish().describe("Strava activity id from list_activities. Takes priority over date."),
        date: date("Day of the activity, used when activity_id is omitted").nullish(),
        sport: sport.nullish().describe("With date: only consider activities in this bucket (swim, bike, run, strength)."),
        image_url: z.string().url().max(2048).nullish().describe("Public http(s) URL of the image. Not stored; only the image is."),
        image_base64: z
          .string()
          .max(6_000_000)
          .nullish()
          .describe("The image bytes as base64 (or a data:image/...;base64, URL). Only for images under about 3 MB: the host caps request bodies at 4.5 MB, so send bigger files as image_url."),
        mime_type: z.string().max(40).nullish().describe("Optional declared type, e.g. image/jpeg. The real type is detected from the bytes."),
        caption: z.string().max(300).nullish().describe("Optional caption shown as the photo's alt text."),
      }),
      annotations: { ...WRITE, idempotentHint: false, openWorldHint: true },
    },
    run(async (args) => addPhoto(args)),
  );

  server.registerTool(
    "update_photo",
    {
      title: "Edit, replace or reorder added photos",
      description:
        "Change photos added through this server (source mcp, ids starting with upload-; see the photos of an activity in list_activities). Any combination of: caption (null or empty clears it), a new image for photo_id (image_url or image_base64; the photo gets a new id in the same position and the old file is deleted), and order (every added photo id of the activity, in the new order). Strava photos (source strava) are read-only: they always come first in Strava's order, and only the Strava app can change or remove them; the site follows automatically.",
      inputSchema: z.object({
        activity_id: z.union([z.string(), z.number()]).describe("Strava activity id from list_activities."),
        photo_id: z.string().min(1).nullish().describe("The added photo to change; required for caption or a new image."),
        caption: z.string().max(300).nullish().describe("New caption; null or empty string clears it. Omit to keep it."),
        image_url: z.string().url().max(2048).nullish().describe("Replacement image URL (see add_photo)."),
        image_base64: z.string().max(6_000_000).nullish().describe("Replacement image as base64 (see add_photo; under about 3 MB)."),
        mime_type: z.string().max(40).nullish(),
        order: z.array(z.string().min(1)).max(50).nullish().describe("Every added photo id of this activity, in the order to show them (after the Strava photos)."),
      }),
      annotations: { ...WRITE, idempotentHint: false, openWorldHint: true },
    },
    run(async (args) => updatePhoto(args)),
  );

  server.registerTool(
    "remove_photo",
    {
      title: "Remove an added photo",
      description:
        "Remove one photo that was added through this server (source mcp) from an activity and delete its file. Strava photos (source strava) are read-only and are refused: the athlete removes those in the Strava app and the site follows. Confirm with the user first.",
      inputSchema: z.object({
        activity_id: z.union([z.string(), z.number()]).describe("Strava activity id from list_activities."),
        photo_id: z.string().min(1).describe("Photo id (upload-...) from that activity's photos list."),
      }),
      annotations: DESTRUCTIVE,
    },
    run(async (args) => removePhoto(args)),
  );

  /* ---------------------------------------------------------------- */
  /* Private training plan                                              */
  /* ---------------------------------------------------------------- */

  const by = z.string().max(40).nullish().describe('Who is making the change, shown in the change log. Pass your own name; left out, it says "Claude".');
  const sessionFields = {
    details: z.string().max(6000).nullish().describe("The session itself, one step per line. The steps should add up to distance_m or minutes."),
    distance_m: z.number().min(0).max(300_000).nullish().describe("Planned distance in metres (6 km is 6000). Swims and runs are planned by distance."),
    start_time: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .nullish()
      .describe("Start time as HH:MM on a 24-hour clock, in the plan's time zone. Leave it out unless he gave a time; null clears it."),
    minutes: z.number().min(0).max(900).nullish().describe("Planned minutes. Rides and lifts are planned by time. Leave it out for swims and runs and it follows the distance."),
    intensity: z.enum(["easy", "quality", "race"]).describe("easy, quality (intervals, threshold, sweet spot, time trials) or race. Used for the load estimate."),
    rpe: z.string().max(20).nullish().describe('Effort out of 10, e.g. "3-4".'),
    target: z.string().max(120).nullish().describe('Pace or power, e.g. "4:00-4:10/km" or "180-200 W".'),
  };

  server.registerTool(
    "get_plan_overview",
    {
      title: "Plan overview",
      description:
        "Start here for anything about the training plan. Returns today (in the plan's own time zone), the block and which week of it, this week's planned and done totals, today's and tomorrow's sessions with their full details, how much of the plan is done so far, the Filippo Score (his estimated fitness, against the plan done exactly), the projected race, current test results, every block, his standing notes (zones, pool hours, rules for squeezed days), and the latest edits he made on the page himself. Times print as minutes:seconds under an hour and hours:minutes from an hour up. Takes no arguments.",
      inputSchema: z.object({}),
      annotations: READ_ONLY,
    },
    run(planTool(async () => getPlanOverview())),
  );

  server.registerTool(
    "get_filippo_score",
    {
      title: "Filippo Score",
      description:
        "His estimated fitness and why it moves: the score now, where it would be if he had done the plan exactly, what causes the difference (missed, longer, shorter, harder or easier sessions) with the sessions behind it, each sport's part, race day, what each session of the next seven days would add, and a day-by-day log of the points gained and leaked. Use it for any question about his fitness, or why the score went up or down.",
      inputSchema: z.object({ days: z.number().int().min(1).max(154).nullish().describe("Days of the log, newest first. 14 when left out.") }),
      annotations: READ_ONLY,
    },
    run(planTool(getFilippoScore)),
  );

  server.registerTool(
    "get_plan",
    {
      title: "Read planned days",
      description:
        "Planned sessions day by day, with ids, details, what was really done that day, the state of each session (done, missed, skipped, today, planned), the Strava activities linked to it, its version, activities linked to no session, notes with ids, and each week's planned and done totals. A session is done when a Strava activity is linked to it, so check that the activity fits the session too. Give week (1 to 22), or from and to (at most 42 days). With no arguments: the next seven days.",
      inputSchema: z.object({
        week: z.number().int().min(1).max(22).nullish().describe("Plan week, 1 to 22. Week 1 starts Mon 2026-11-02."),
        from: date("First day").nullish(),
        to: date("Last day, inclusive").nullish(),
      }),
      annotations: READ_ONLY,
    },
    run(planTool(getPlan)),
  );

  server.registerTool(
    "list_plan_changes",
    {
      title: "What changed in the plan",
      description:
        "Every edit to the plan, newest first: when, by whom, and in plain words what changed. made_in app gives only the edits he made on the page. Keep latest_id and pass it as after_id next time to get only what is new.",
      inputSchema: z.object({
        since: z.string().max(40).nullish().describe("Only changes after this date or timestamp, e.g. 2026-12-23T16:00:00Z."),
        after_id: z.number().int().min(0).nullish().describe("Only changes after this change id."),
        made_in: z.enum(["app", "mcp"]).nullish().describe("app: edited by him on the page. mcp: edited through these tools."),
        limit: z.number().int().min(1).max(200).optional().describe("Default 50."),
      }),
      annotations: READ_ONLY,
    },
    run(planTool(listPlanChanges)),
  );

  server.registerTool(
    "add_plan_sessions",
    {
      title: "Add planned sessions",
      description:
        "Add one or more sessions to the plan. Read the days first with get_plan so nothing is added twice. They are saved one by one: if stopped is not null, that one and those after it were not added, so send only those again. Returns the new sessions with their ids and the totals of the weeks they fall in.",
      inputSchema: z.object({
        sessions: z
          .array(z.object({ date: date("Day of the session"), sport, title: z.string().min(1).max(160).describe("Short name, e.g. Long run."), ...sessionFields, intensity: sessionFields.intensity.optional() }))
          .min(1)
          .max(40),
        by,
      }),
      annotations: { ...WRITE, idempotentHint: false },
    },
    run(planTool(addPlanSessions)),
  );

  server.registerTool(
    "update_plan_session",
    {
      title: "Edit a planned session",
      description:
        "Change one planned session: only the fields you pass change. A new distance scales the time at the pace it was planned at, and a ride's new time scales its distance, unless you pass both; rewrite details yourself when the set changes. Give a new date to move it; it goes last that day unless you pass position. Strava marks sessions done on its own, so leave status and the actual_ fields alone unless he skipped it, did it without recording it, or Strava recorded it wrong. strava_activity_ids corrects which activities a session is linked to; it never changes the activity on Strava. Returns before, after and the new week totals.",
      inputSchema: z.object({
        id: z.string().min(1).describe("Session id from get_plan."),
        fields: z.object({
          date: date("New day").optional(),
          sport: sport.optional(),
          title: z.string().min(1).max(160).optional(),
          ...sessionFields,
          intensity: sessionFields.intensity.optional(),
          position: z.number().int().min(0).max(20).optional().describe("Order within the day, 0 first."),
          status: z.enum(["done", "skipped"]).nullable().optional().describe("Overrules Strava for this session; null hands it back. done alone adds no time or distance to the week, so give the actual_ fields with it."),
          actual_distance_m: z.number().min(0).max(300_000).nullish().describe("What he really covered, in metres. Replaces Strava's distance for that sport that day; null hands it back."),
          actual_minutes: z.number().min(0).max(900).nullish().describe("What it really took, in minutes. Replaces Strava's time for that sport that day; null hands it back."),
          strava_activity_ids: z
            .array(z.string().regex(/^\d+$/))
            .max(12)
            .nullable()
            .optional()
            .describe("The Strava activities this session was done with: the whole list, replacing what is linked now. Ids are in get_plan (strava and unlinked_activities) and list_activities. [] unlinks everything; null goes back to automatic matching."),
        }),
        version: z.number().int().nullish().describe("The version from get_plan. Pass it every time: if he has edited the session since, the call is refused instead of overwriting him."),
        by,
      }),
      annotations: WRITE,
    },
    run(planTool(updatePlanSession)),
  );

  server.registerTool(
    "remove_plan_session",
    {
      title: "Remove a planned session",
      description: "Take one session out of the plan. It stays in the change log and he can bring it back with Undo on the page. To skip a session but keep it visible, use update_plan_session with status skipped.",
      inputSchema: z.object({ id: z.string().min(1).describe("Session id from get_plan."), by }),
      annotations: DESTRUCTIVE,
    },
    run(planTool(removePlanSession)),
  );

  server.registerTool(
    "scale_plan_weeks",
    {
      title: "Make weeks lighter or bigger",
      description:
        "Scale the easy runs and rides of one week, or of a stretch of weeks such as a block, by a percentage. Works from tomorrow on. Quality and race sessions, swims and lifts keep their size because they are written out rep by rep; edit those one by one. Each call scales what is there now, so repeating it scales twice; to go back, restore the before sizes it returns. Returns what changed, the new week totals and the projected race.",
      inputSchema: z.object({
        from_week: z.number().int().min(1).max(22),
        to_week: z.number().int().min(1).max(22).nullish().describe("Last week, inclusive. Leave it out for a single week."),
        percent: z.number().min(-50).max(50).describe("-10 is ten percent lighter, 10 is ten percent bigger."),
        by,
      }),
      annotations: { ...WRITE, idempotentHint: false },
    },
    run(planTool(scalePlanWeeks)),
  );

  server.registerTool(
    "update_plan_week",
    {
      title: "Edit a week",
      description: "Change a week's focus line, whether it is a recovery week, or its notes. Sessions are edited one by one with update_plan_session.",
      inputSchema: z.object({
        week: z.number().int().min(1).max(22),
        focus: z.string().max(200).optional(),
        recovery: z.boolean().optional(),
        notes: z.string().max(4000).nullish().describe("null clears them."),
        by,
      }),
      annotations: WRITE,
    },
    run(planTool(updatePlanWeek)),
  );

  server.registerTool(
    "update_plan_block",
    {
      title: "Edit a block",
      description: "Rename a training block, change its focus or key sessions, or move its first or last week. Neighbouring blocks give way so every week keeps one block. Sessions do not move. Returns every block.",
      inputSchema: z.object({
        id: z.string().min(1).describe("Block id from get_plan_overview."),
        name: z.string().max(60).optional(),
        start_week: z.number().int().min(1).max(22).optional(),
        end_week: z.number().int().min(1).max(22).optional(),
        focus: z.string().max(400).nullish(),
        key_sessions: z.string().max(1000).nullish(),
        by,
      }),
      annotations: WRITE,
    },
    run(planTool(updatePlanBlock)),
  );

  server.registerTool(
    "update_plan_settings",
    {
      title: "Edit plan settings and profile",
      description: "Change the plan's time zone (which day counts as today), weight, goal time, the threshold heart rates used for the load estimate, when the bike gets aero bars, his standing notes, or his profile (name, birthday, home, height, heart rates, health, gear, fuel, about). Send only what changes. A text replaces the whole field, so read it in get_plan_overview first; an empty string or null clears a profile field.",
      inputSchema: z.object({
        time_zone: z.string().max(60).optional().describe("e.g. America/Chicago or America/New_York."),
        weight_kg: z.number().optional(),
        goal_sec: z.number().int().optional().describe("Goal finish in seconds (5:30:00 is 19800)."),
        threshold_hr_bike: z.number().int().optional(),
        threshold_hr_run: z.number().int().optional(),
        aero_bars_from: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).optional().describe("Day the bike has clip-on aero bars from (YYYY-MM-DD), for the projected bike split. Empty string if none are planned."),
        standing_notes: z.string().max(6000).optional(),
        name: z.string().max(80).optional(),
        birth_date: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).optional().describe("YYYY-MM-DD."),
        home: z.string().max(120).optional().describe("Where he lives and trains."),
        height_cm: z.number().nullish(),
        resting_hr: z.number().int().nullish(),
        max_hr: z.number().int().nullish().describe("Highest heart rate he has seen."),
        health: z.string().max(4000).optional().describe("Injuries, allergies, anything to train around, in his words."),
        gear: z.string().max(4000).optional().describe("Bike, shoes, wetsuit, watch."),
        fuel: z.string().max(4000).optional().describe("What he eats and drinks on long sessions."),
        about: z.string().max(4000).optional().describe("Anything else worth knowing about him."),
        by,
      }),
      annotations: WRITE,
    },
    run(planTool(updatePlanSettings)),
  );

  server.registerTool(
    "add_test_result",
    {
      title: "Record a test result",
      description: "Record a test so projections start from it: ftp_w (watts), run_5k_sec (5K time in seconds) or swim_100_sec (threshold pace per 100 m in seconds, CSS). Only numbers he gave or that a test produced.",
      inputSchema: z.object({
        date: date("Day of the test"),
        kind: z.enum(["ftp_w", "run_5k_sec", "swim_100_sec"]),
        value: z.number().positive(),
        note: z.string().max(300).nullish(),
        by,
      }),
      annotations: { ...WRITE, idempotentHint: false },
    },
    run(planTool(addTestResult)),
  );

  server.registerTool(
    "post_plan_note",
    {
      title: "Post a note or briefing",
      description:
        "Put a note on a day of the plan. Use kind briefing for the evening briefing, dated the day that is ending (a second one for the same day replaces the first; the page keeps showing it as the last briefing on the days after), felt for how a session felt in his words, and note for anything else. Plain text, no Markdown; blank lines separate paragraphs.",
      inputSchema: z.object({
        date: date("Day the note is about"),
        body: z.string().min(1).max(8000),
        kind: z.enum(["briefing", "note", "felt"]).optional().describe("Default note."),
        replace: z.boolean().optional().describe("Replace that day's notes of the same kind. Default true for briefings, false otherwise."),
        by,
      }),
      annotations: { ...WRITE, idempotentHint: false },
    },
    run(planTool(postPlanNote)),
  );

  server.registerTool(
    "remove_plan_note",
    {
      title: "Remove a note",
      description: "Remove one note or briefing by id. It stays in the change log and can be undone on the page.",
      inputSchema: z.object({ id: z.string().min(1).describe("Note id from get_plan (each day's notes)."), by }),
      annotations: DESTRUCTIVE,
    },
    run(planTool(removePlanNote)),
  );
}
