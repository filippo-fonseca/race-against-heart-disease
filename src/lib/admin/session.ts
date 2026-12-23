import { createHmac } from "node:crypto";
import { safeEqual } from "../safe-equal";

/**
 * The admin session token, with no Next imports so tests can exercise it. See
 * auth.ts for the cookie and the guards around it.
 */

export const SESSION_DAYS = 7;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;

function sessionSecret(): string | null {
  const s = process.env.ADMIN_SESSION_SECRET;
  return s && s.length >= 16 ? s : null;
}

function sign(exp: string, secret: string): string {
  return createHmac("sha256", secret).update(exp, "utf8").digest("base64url");
}

/** `<exp>.<base64url hmac>`; `exp` is unix milliseconds. */
export function createSessionToken(now = Date.now()): string | null {
  const secret = sessionSecret();
  if (!secret) return null;
  const exp = String(now + SESSION_MS);
  return `${exp}.${sign(exp, secret)}`;
}

export function verifySessionToken(token: string | undefined | null, now = Date.now()): boolean {
  const secret = sessionSecret();
  if (!secret || !token) return false;
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const exp = token.slice(0, dot);
  const mac = token.slice(dot + 1);
  if (!/^\d{1,16}$/.test(exp) || mac.length === 0) return false;
  if (!safeEqual(mac, sign(exp, secret))) return false;
  return Number(exp) > now;
}

/** A fresh token when a valid one is more than a day old, so daily use never signs him out. */
export function renewedToken(token: string | undefined | null, now = Date.now()): string | null {
  if (!token || !verifySessionToken(token, now)) return null;
  const age = SESSION_MS - (Number(token.slice(0, token.indexOf("."))) - now);
  return age > 24 * 60 * 60 * 1000 ? createSessionToken(now) : null;
}
