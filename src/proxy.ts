import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { cloudEnabled, supabaseConfig } from "./server/supabase/config";
import { isWorkspacePath } from "./workspace-path";
import { verifiedUser } from "./server/supabase/verified-user";

// This reserved URL deliberately has no route. Let Next render not-found
// directly even when a local rewrite re-enters the proxy.
const missingPage = "/nenalezeno";

const publicFiles = new Set([
  "/favicon.ico",
  "/icon.svg",
  "/untangle-share.jpg",
  "/robots.txt",
  "/sitemap.xml",
]);

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (!cloudEnabled() || publicFiles.has(pathname) || pathname === missingPage)
    return NextResponse.next();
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
  // Local signature check (no Auth round trip); also refreshes an expired session.
  const user = await verifiedUser(client);
  const publicRoute =
    pathname === "/" ||
    pathname === "/welcome" ||
    pathname === "/login" ||
    pathname.startsWith("/auth/") ||
    pathname === "/api/auth";
  if (!user && !publicRoute) {
    // Unknown guest URLs go to a fixed missing route, never through to an
    // unrecognized application page. Private modules keep their login redirect.
    const denied = pathname.startsWith("/api/")
      ? NextResponse.json({ error: "Přihlaste se znovu." }, { status: 401 })
      : isWorkspacePath(pathname)
        ? NextResponse.redirect(
            new URL(
              "/login",
              `${request.nextUrl.protocol}//${request.headers.get("host") ?? request.nextUrl.host}`,
            ),
          )
        : NextResponse.rewrite(new URL(missingPage, request.url), {
            status: 404,
          });
    response.cookies.getAll().forEach((cookie) => denied.cookies.set(cookie));
    denied.headers.set("Cache-Control", "private, no-store");
    return denied;
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
