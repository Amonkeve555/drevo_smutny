import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { cloudEnabled } from "@/server/supabase/config";
import { readAuthForm } from "@/server/supabase/auth-form";
import {
  recoveryClient,
  recoveryOrigin,
  recoveryCode,
  recoveryVerifier,
} from "@/server/supabase/recovery";

const page = "/auth/password";
const invalid = page + "?error=expired";

function redirect(origin: string, path: string) {
  const response = NextResponse.redirect(new URL(path, origin), 303);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
function cookie(
  response: NextResponse,
  name: string,
  value: string,
  maxAge: number,
) {
  response.cookies.set(name, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/auth",
    maxAge,
  });
}

// Strip the single-use code before rendering any page. Merely opening the
// email must never sign the visitor in or modify an account.
export function GET(request: NextRequest) {
  if (!cloudEnabled()) return new Response(null, { status: 404 });
  const origin = request.nextUrl.protocol + "//" + request.headers.get("host");
  if (!recoveryOrigin(origin)) return new Response(null, { status: 403 });
  const code = request.nextUrl.searchParams.get("code");
  if (
    !code ||
    !/^[a-zA-Z0-9_-]{16,256}$/.test(code) ||
    !request.cookies.get(recoveryVerifier)?.value
  )
    return redirect(origin, invalid);
  const response = redirect(origin, page + "?step=new");
  cookie(response, recoveryCode, code, 300);
  return response;
}

export async function POST(request: NextRequest) {
  const input = await readAuthForm(request);
  if (input instanceof Response) return input;
  const { origin, form } = input;
  if (!recoveryOrigin(origin)) return new Response(null, { status: 403 });
  if (form.get("action") === "request") {
    const email = z.email().max(254).safeParse(form.get("email")?.trim());
    if (!email.success) return redirect(origin, page + "?error=email");
    const client = recoveryClient();
    const { error } = await client.auth.resetPasswordForEmail(email.data, {
      redirectTo: origin + "/auth/recovery",
    });
    const verifier = client.verifier();
    // Never reveal whether this address belongs to a user.
    if (!verifier || (error && (!error.status || error.status >= 500)))
      return redirect(origin, page + "?error=service");
    const response = redirect(origin, page + "?step=sent");
    cookie(response, recoveryVerifier, verifier, 3600);
    cookie(response, recoveryCode, "", 0);
    return response;
  }
  if (form.get("action") !== "update")
    return new Response(null, { status: 400 });
  const code = request.cookies.get(recoveryCode)?.value;
  const verifier = request.cookies.get(recoveryVerifier)?.value;
  if (!code || !verifier) return redirect(origin, invalid);
  const password = form.get("password");
  if (
    !password ||
    password.length < 12 ||
    password.length > 128 ||
    password !== form.get("confirm")
  )
    return redirect(origin, page + "?step=new&error=password");

  const finish = (path: string) => {
    const response = redirect(origin, path);
    cookie(response, recoveryCode, "", 0);
    cookie(response, recoveryVerifier, "", 0);
    return response;
  };
  const { auth } = recoveryClient(verifier);
  const exchanged = await auth.exchangeCodeForSession(code);
  if (
    exchanged.error ||
    !exchanged.data.session ||
    exchanged.data.user.is_anonymous
  )
    return finish(invalid);
  try {
    const { error } = await auth.updateUser({ password });
    if (error) return finish(page + "?error=update");
    return finish("/login?reset=done");
  } finally {
    await auth.signOut({ scope: "local" });
  }
}
