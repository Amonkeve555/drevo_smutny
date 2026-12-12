import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { cloudEnabled, supabaseConfig } from "./server/supabase/config";

export async function proxy(request: NextRequest) {
  if (!cloudEnabled()) return NextResponse.next();
  let config;
  try {
    config = supabaseConfig();
  } catch {
    return new NextResponse("Přihlášení zatím není nakonfigurováno.", {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
  let response = NextResponse.next({ request });
  const client = createServerClient(config.url, config.key, {
    cookieOptions: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(values) {
        values.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        values.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  const publicRoute =
    request.nextUrl.pathname === "/" ||
    request.nextUrl.pathname === "/welcome" ||
    request.nextUrl.pathname === "/login" ||
    request.nextUrl.pathname.startsWith("/auth/") ||
    request.nextUrl.pathname === "/api/auth";
  if ((!user || error || user.is_anonymous) && !publicRoute) {
    const denied = request.nextUrl.pathname.startsWith("/api/")
      ? NextResponse.json({ error: "Přihlaste se znovu." }, { status: 401 })
      : NextResponse.redirect(
          new URL(
            "/login",
            `${request.nextUrl.protocol}//${request.headers.get("host") ?? request.nextUrl.host}`,
          ),
        );
    response.cookies.getAll().forEach((cookie) => denied.cookies.set(cookie));
    denied.headers.set("Cache-Control", "private, no-store");
    return denied;
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
