import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { before, test } from "node:test";

process.env.ADMIN_SESSION_SECRET = "test-secret-that-is-long-enough";
const DAY = 24 * 60 * 60 * 1000;
let auth: typeof import("../../admin/session");

before(async () => {
  auth = await import("../../admin/session");
});

test("a session is only valid with the right signature and before it expires", () => {
  const now = Date.now();
  const token = auth.createSessionToken(now)!;
  assert.ok(auth.verifySessionToken(token, now));
  assert.ok(!auth.verifySessionToken(token, now + 8 * DAY));
  assert.ok(!auth.verifySessionToken(`${now + 30 * DAY}.${token.split(".")[1]}`, now));
  assert.ok(!auth.verifySessionToken(`${now + DAY}.${createHmac("sha256", "wrong").update(String(now + DAY)).digest("base64url")}`, now));
  for (const bad of [undefined, null, "", ".", "abc", `${now + DAY}.`]) assert.ok(!auth.verifySessionToken(bad, now));
});

test("daily use renews the session, an old or forged one is not renewed", () => {
  const now = Date.now();
  const token = auth.createSessionToken(now)!;
  assert.equal(auth.renewedToken(token, now + DAY / 2), null);
  const fresh = auth.renewedToken(token, now + 2 * DAY)!;
  assert.ok(auth.verifySessionToken(fresh, now + 8 * DAY));
  assert.equal(auth.renewedToken(token, now + 8 * DAY), null);
  assert.equal(auth.renewedToken("1.x", now), null);
});
