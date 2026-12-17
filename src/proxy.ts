import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { home } from "./features/landing/site";
import { cloudEnabled, supabaseConfig } from "./server/supabase/config";
import { isWorkspacePath } from "./workspace-path";
import { verifiedUser } from "./server/supabase/verified-user";

// This reserved URL deliberately has no route. Let Next render not-found
// directly even when a local rewrite re-enters the proxy.
const missingPage = "/nenalezeno";

const legacyHosts = new Set([
  "business-hub-weld.vercel.app",
  "business-hub-aib-iz.vercel.app",
  "business-hub-git-main-aib-iz.vercel.app",
]);

function canonicalRedirect(request: NextRequest) {
  const { pathname, search, searchParams } = request.nextUrl;
  if (
    !legacyHosts.has(request.headers.get("host")?.toLowerCase() ?? "") ||
    (request.method !== "GET" && request.method !== "HEAD") ||
    pathname === "/api" ||
    pathname.startsWith("/api/")
  )
    return;

  // Recovery codes and the cookies needed to use them belong to the
  // requesting host. Only move a fresh password request to the new site.
  if (
    pathname.startsWith("/auth/") &&
    (pathname !== "/auth/password" ||
      searchParams.has("step") ||
      searchParams.has("error"))
  )
    return;

  const target = new URL(home);
  target.pathname = pathname;
  target.search = search;
  return NextResponse.redirect(target, {
    status: 308,
    headers: { "Cache-Control": "private, no-store" },
  });
}

const publicFiles = new Set([
  "/favicon.ico",
  "/icon.svg",
  "/untangle-share.jpg",
  "/robots.txt",
  "/sitemap.xml",
]);

export async function proxy(request: NextRequest) {
  const redirect = canonicalRedirect(request);
  if (redirect) return redirect;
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
