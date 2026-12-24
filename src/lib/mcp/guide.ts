/**
 * The operating guide served by the get_guide tool: which tool to use for
 * what, and the rules the descriptions alone cannot carry. It is a tool
 * because some clients never show an agent the server instructions, or keep
 * an old copy of them, while a tool result is always current.
 *
 * The repository is public: rules only, never plan, note or test data.
 * src/lib/mcp/__tests__/guide.test.ts fails if it names a tool that is gone.
 */

export const GUIDE_POINTER = "First time here, or about to change something? Call get_guide once: which tool to use for what, and the rules for the log and the plan.";

export const GUIDE = {
  two_halves: {
    public_log: "What he did, mirrored from his Strava. Shown to anyone on the site. Tools: list_activities, log_activities, update_activity, delete_activity, resync_strava, and the photo tools.",
    private_plan: "What he is meant to do, with notes, tests and a projected race, at /plan. Only he and this server can see it. Tools: every tool with plan in its name, and add_test_result.",
    access: "Every tool is listed to every agent. If your own instructions keep you to one half, stay in it.",
  },
  start: [
    "Question about what he has done, or the fundraiser: get_overview, then list_activities or get_fundraising.",
    "Question about what to do, how the plan is going or the projected race: get_plan_overview. It holds today and tomorrow in full; use get_plan for other days.",
    "He edits the plan himself on the page. Read it again before each answer or change instead of trusting what you read earlier.",
    "The two halves can disagree on what day it is: get_overview uses America/New_York, the plan uses its own time_zone, which moves when he travels. For the plan, use the today that get_plan_overview returns.",
  ],
  common_jobs: {
    "What should I do today?": "get_plan_overview. Give the session's details, target and rpe, and read standing_notes, which hold his zones and his rules for squeezed days.",
    "How fit am I, or why did my score move?": "get_filippo_score. Lead with the score and against_plan, then name the one or two sessions that moved it most. A drop in a recovery week or the taper is planned, so say so.",
    "Move, swap or shorten a session": "get_plan for the days involved, then update_plan_session with the id and the version you read. Move it with a new date rather than removing and adding. If the size changes, rewrite details too so the written set still adds up to the new distance.",
    "Make a week lighter or bigger": "scale_plan_weeks. Call it once: running it again scales again. It leaves quality sessions, swims and lifts alone, so edit those one by one.",
    "Skip a session": "update_plan_session with status skipped, which keeps it visible. Use remove_plan_session only when it should not be in the plan at all.",
    "I just finished a workout": "Recorded on a watch or phone: it arrives from Strava on its own; if it is missing, call resync_strava, then look again. The plan marks the session done by itself, so do not set status.",
    "I did it but did not record it": "Ask whether it should go on Strava, which is public. If yes, log_activities and the plan follows. If no, update_plan_session with status done plus actual_minutes, and actual_distance_m for a swim, ride or run: status alone adds no time or distance to the week.",
    "That's the wrong activity, or one is missing": "update_plan_session with strava_activity_ids: the whole list for that session, from the strava and unlinked_activities in get_plan or from list_activities. Any day or sport works, and a session can have several. [] unlinks everything, null goes back to automatic matching. His own choices show as matched by hand: change them only when he asks.",
    "Evening briefing": "Read get_plan_overview, and list_plan_changes with made_in app and the latest_id you kept from last time as after_id. Then post_plan_note with kind briefing, dated the day that is ending. It appears on that day, and as the last briefing on the days after it, until a newer one. Posting again for the same day replaces it.",
    "How a session felt": "post_plan_note with kind felt, in his own words, dated the day of the session.",
    "A test result": "add_test_result, only with a number he gave or a test produced. A new result moves the projected race more than anything else, so tell him how it moved.",
    "Something about him changed (weight, a sore knee, new shoes)": "update_plan_settings, with only what he told you. His profile is in get_plan_overview; read health and gear there before you suggest a session.",
    "Undo your own change": "There is no undo tool. Put the old values back from the before you were given, or tell him to press Undo in the change log on the page, which also brings back removed sessions and notes.",
  },
  reading_the_plan: [
    "A session is done when a Strava activity is linked to it (strava.activities). Links are made by themselves, by day and sport, in order. Size is not checked, and one recording can cover two sessions of its sport that day: one short lift marks both done. Look at the linked activity before you praise or worry.",
    "state is done, missed (the day has passed), skipped, today (due today, not done yet) or planned. overrides is set only when somebody overruled Strava.",
    "actual_distance_m and actual_minutes replace Strava's total for that sport on that day. With two sessions of one sport that day, set them on both.",
    "Linking or unlinking decides whether a session is done, not the totals: weekly hours and the projection count every activity, linked or not. unlinked_activities on a day are workouts that belong to no session.",
    "Times print as minutes:seconds under an hour and hours:minutes from an hour up: a swim of 38:00 is 38 minutes, a finish of 5:30 is five and a half hours.",
    "Distances are metres in the plan (distance_m) and kilometres in the log (distance_km). Runs and swims are planned by distance, rides and lifts by time. Lifts never count in endurance_hours.",
    "this_week.done covers a week still in progress. Say it is this week's, and do not call him behind because of days that have not come yet.",
    "The Filippo Score is an estimate of fitness, not a grade. Points are small: a normal session adds about 1 and a night takes about 1/42 of the score. Being ahead of the plan is not a goal in itself.",
    "The projected race is an estimate. Give race_day with its likely_range, and call race_day_stretch the best case.",
  ],
  writing_rules: [
    "Pass your own name as by on every plan write, so the change log shows who did it.",
    "Pass version when you edit a session. If the call is refused as changed, read the day again, and reapply your edit only if it still makes sense.",
    "Never invent a number, a start time or a result. Leave optional fields out instead.",
    "If he asked for the change, make it, then say what changed and how the week's total moved. If it was your idea, propose it first.",
    "Confirm with him before log_activities, because nothing here can delete an activity from Strava, and before remove_photo.",
    "If a write fails partway or times out, read before you retry: log_activities, add_plan_sessions, scale_plan_weeks, add_photo and add_test_result all act again when repeated.",
    "An error message says what to fix. If it says Strava refused the write, he has to reconnect Strava; retrying will not help.",
  ],
  privacy: "Nothing from the plan, its notes, his profile or his tests goes anywhere public unless he asks: not in Strava names or descriptions, photo captions, or a public repository.",
} as const;
