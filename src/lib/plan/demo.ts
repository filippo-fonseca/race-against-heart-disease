/**
 * `/plan?demo=1` shows a made-up plan so the page can be looked at without
 * signing in. Off in production, where the only way in is the login.
 */
export function demoAllowed(): boolean {
  return process.env.VERCEL_ENV !== "production";
}
