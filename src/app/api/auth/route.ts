import { NextResponse } from "next/server";
import { z } from "zod";
import { readAuthForm } from "@/server/supabase/auth-form";
import { serverSupabase } from "@/server/supabase/client";

export async function POST(request: Request) {
  const input = await readAuthForm(request);
  if (input instanceof Response) return input;
  const { origin, form } = input;
  const client = await serverSupabase();
  if (form.get("action") === "logout") {
    const { error } = await client.auth.signOut({ scope: "local" });
    return NextResponse.redirect(
      new URL(error ? "/?authError=logout" : "/?signedOut=1", origin),
      303,
    );
  }
  const parsed = z
    .object({ email: z.email().max(254), password: z.string().min(1).max(128) })
    .safeParse({
      email: String(form.get("email") ?? "").trim(),
      password: form.get("password"),
    });
  if (!parsed.success)
    return NextResponse.redirect(
      new URL("/login?error=credentials", origin),
      303,
    );
  const { error } = await client.auth.signInWithPassword(parsed.data);
  const response = NextResponse.redirect(
    new URL(error ? "/login?error=credentials" : "/", origin),
    303,
  );
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
