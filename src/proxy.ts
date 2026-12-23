import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_COOKIE, isAdminRequest, renewedToken, sessionCookieOptions } from "@/lib/admin/auth";
import { demoAllowed } from "@/lib/plan/demo";

/**
 * Gate for the private pages. `/admin/**` and `/plan/**` (except their login
 * pages) redirect to their login without a valid session; `/api/admin/**`
 * answers 401. This is the optimistic check; every page, action, and route
 * re-verifies on its own. A session in use is renewed once a day, so it only
 * runs out after a week away.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === "/admin/login" || pathname === "/plan/login") return NextResponse.next();
  if (isAdminRequest(request)) {
    const response = NextResponse.next();
    const token = renewedToken(request.cookies.get(ADMIN_COOKIE)?.value);
    if (token) response.cookies.set(ADMIN_COOKIE, token, sessionCookieOptions);
    return response;
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const isPlan = pathname === "/plan" || pathname.startsWith("/plan/");
  // Made-up data for looking at the page on a preview; never in production.
  if ((pathname === "/plan" || pathname === "/plan/settings") && request.nextUrl.searchParams.get("demo") === "1" && demoAllowed()) return NextResponse.next();
  const login = new URL(isPlan ? "/plan/login" : "/admin/login", request.url);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*", "/plan/:path*"],
};
