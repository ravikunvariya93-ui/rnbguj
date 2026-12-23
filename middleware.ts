import NextAuth from "next-auth";
import { authConfig } from "./auth.config";
import { NextResponse } from "next/server";

const { auth } = NextAuth(authConfig);

const ICDS_ALLOWED_APIS: { prefix: string; methods: string[] }[] = [
  { prefix: "/api/me", methods: ["GET"] },
  { prefix: "/api/progress", methods: ["POST"] },
  { prefix: "/api/upload", methods: ["POST"] },
  { prefix: "/api/blob", methods: ["GET"] },
];

export default auth((req) => {
  const isLoggedIn = !!req.auth;
  const pathname = req.nextUrl.pathname;
  const isAuthPage = pathname.startsWith("/login");
  const isApiAuthRoute = pathname.startsWith("/api/auth");
  const isApiRoute = pathname.startsWith("/api/");

  if (isApiAuthRoute) {
    return NextResponse.next();
  }

  if (isAuthPage) {
    if (isLoggedIn) {
      return NextResponse.redirect(new URL("/", req.nextUrl));
    }
    return NextResponse.next();
  }

  if (!isLoggedIn) {
    // APIs must get JSON 401, not an HTML redirect to /login
    if (isApiRoute) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/login", req.nextUrl));
  }

  const sessionUser = req.auth?.user as { role?: string; roles?: string[] } | undefined;
  const roles = [sessionUser?.role, ...(sessionUser?.roles || [])].filter(Boolean);
  if (roles.includes("ICDS") && !roles.includes("ADMIN")) {
    if (pathname === "/progress/buildings") {
      return NextResponse.next();
    }
    if (isApiRoute) {
      const allowed = ICDS_ALLOWED_APIS.some(
        (a) => (pathname === a.prefix || pathname.startsWith(a.prefix + "/")) && a.methods.includes(req.method)
      );
      if (allowed) return NextResponse.next();
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }
    return NextResponse.redirect(new URL("/progress/buildings", req.nextUrl));
  }

  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|offline.html|icons/).*)"],
};
