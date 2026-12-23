import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection, type NextRequest } from "next/server";
import { safeEqual } from "../safe-equal";
import { SESSION_DAYS, createSessionToken, renewedToken, verifySessionToken } from "./session";

/**
 * Single-admin auth for /admin and /plan. The password lives in ADMIN_PASSWORD and is
 * compared in constant time; a successful login sets `rahd_admin`, an
 * httpOnly cookie carrying an expiry timestamp and an HMAC-SHA256 over it
 * keyed with ADMIN_SESSION_SECRET. Nothing here ever logs a secret.
 *
 * `requireAdmin()` is for Server Components and Server Actions (it reads
 * cookies() and redirects); `isAdminRequest(req)` is the proxy's cheap check
 * on the raw request. Both verify the same signature.
 */

export const ADMIN_COOKIE = "rahd_admin";
export { SESSION_DAYS, createSessionToken, renewedToken, verifySessionToken };

const LOGIN_PATH = "/admin/login";

/* ------------------------------------------------------------------ */
/* Password and cookie                                                 */
/* ------------------------------------------------------------------ */

/** True when `candidate` matches ADMIN_PASSWORD. False when the env is unset. */
export function checkPassword(candidate: string): boolean {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || typeof candidate !== "string") return false;
  return safeEqual(candidate, expected);
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_DAYS * 24 * 60 * 60,
};

/** Set the session cookie. Call from a Server Action or Route Handler only. */
export async function startSession(): Promise<boolean> {
  const token = createSessionToken();
  if (!token) return false;
  (await cookies()).set(ADMIN_COOKIE, token, sessionCookieOptions);
  return true;
}

/** Clear the session cookie. Call from a Server Action or Route Handler only. */
export async function endSession(): Promise<void> {
  (await cookies()).delete(ADMIN_COOKIE);
}

/* ------------------------------------------------------------------ */
/* Guards                                                              */
/* ------------------------------------------------------------------ */

/** Whether the current request carries a valid session (no redirect). */
export async function isAdmin(): Promise<boolean> {
  // Session expiry is checked against the clock, so this is request-time work.
  await connection();
  return verifySessionToken((await cookies()).get(ADMIN_COOKIE)?.value);
}

/**
 * For Server Components and Server Actions: resolves when the caller is the
 * admin, otherwise redirects to the login page. Reads cookies(), so with
 * Cache Components the caller must sit inside a Suspense boundary.
 */
export async function requireAdmin(loginPath: "/admin/login" | "/plan/login" = LOGIN_PATH): Promise<void> {
  if (!(await isAdmin())) redirect(loginPath);
}

/** For the proxy: same check against the raw request's cookies. */
export function isAdminRequest(req: NextRequest): boolean {
  return verifySessionToken(req.cookies.get(ADMIN_COOKIE)?.value);
}

/* ------------------------------------------------------------------ */
/* Login rate limit (best effort, per server instance)                 */
/* ------------------------------------------------------------------ */

const LIMIT_ATTEMPTS = 5;
const LIMIT_WINDOW_MS = 15 * 60 * 1000;

type Bucket = { count: number; resetAt: number };
const attempts = new Map<string, Bucket>();

function sweep(now: number): void {
  if (attempts.size < 1000) return;
  for (const [ip, b] of attempts) if (b.resetAt <= now) attempts.delete(ip);
}

/** Best-effort client address from the proxy headers; "unknown" when absent. */
export async function clientIp(): Promise<string> {
  const h = await headers();
  const fwd = h.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim() || "unknown";
  return h.get("x-real-ip")?.trim() || "unknown";
}

/** True when the IP still has login attempts left in the current window. */
export function loginAllowed(ip: string, now = Date.now()): boolean {
  const b = attempts.get(ip);
  if (!b || b.resetAt <= now) return true;
  return b.count < LIMIT_ATTEMPTS;
}

/** Record a failed attempt. */
export function recordFailedLogin(ip: string, now = Date.now()): void {
  sweep(now);
  const b = attempts.get(ip);
  if (!b || b.resetAt <= now) {
    attempts.set(ip, { count: 1, resetAt: now + LIMIT_WINDOW_MS });
  } else {
    b.count += 1;
  }
}

/** Forget the IP's failures after a successful login. */
export function clearLoginAttempts(ip: string): void {
  attempts.delete(ip);
}
