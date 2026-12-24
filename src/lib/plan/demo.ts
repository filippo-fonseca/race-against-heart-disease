/**
 * `/plan?demo=1` and `/plan/settings?demo=1` show a made-up plan so the pages can be looked at without
 * signing in. Off in production, where the only way in is the login.
 */
export function demoAllowed(): boolean {
  return process.env.VERCEL_ENV !== "production";
}
