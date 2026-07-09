import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "asc_user_id";
const PASSWORD_CHANGE_REQUIRED_COOKIE = "asc_password_change_required";

const protectedPrefixes = [
  "/account",
  "/dashboard",
  "/students",
  "/classes",
  "/calendar",
  "/memos",
  "/messages",
  "/omr",
  "/operations",
  "/staff",
  "/tasks",
  "/users",
  "/work",
];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasSession = Boolean(request.cookies.get(SESSION_COOKIE)?.value);
  const passwordChangeRequired = request.cookies.get(PASSWORD_CHANGE_REQUIRED_COOKIE)?.value === "1";
  const isProtectedPath = protectedPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  const isAccountPath = pathname === "/account" || pathname.startsWith("/account/");

  if (!hasSession && isProtectedPath) {
    const loginUrl = new URL("/auth/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (hasSession && passwordChangeRequired && isProtectedPath && !isAccountPath) {
    const accountUrl = new URL("/account", request.url);
    accountUrl.searchParams.set("required", "1");
    return NextResponse.redirect(accountUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/account/:path*",
    "/students/:path*",
    "/classes/:path*",
    "/calendar/:path*",
    "/memos/:path*",
    "/messages/:path*",
    "/omr/:path*",
    "/operations/:path*",
    "/staff/:path*",
    "/tasks/:path*",
    "/users/:path*",
    "/work/:path*",
    "/auth/login",
    "/auth/signup",
    "/login",
  ],
};
