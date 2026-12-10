import { NextResponse, type NextRequest } from "next/server";

// Optimistic check only: sends visitors without a session cookie to the login page.
// Real authorization happens in each page and Server Action via requireUser().
const PROTECTED = ["/admin", "/teacher", "/student", "/parent"];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const needsLogin = PROTECTED.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (needsLogin && !request.cookies.has("sd_session")) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/teacher/:path*", "/student/:path*", "/parent/:path*"],
};
