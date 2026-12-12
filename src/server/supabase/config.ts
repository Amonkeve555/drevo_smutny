export function cloudEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return env.BUSINESS_HUB_STORAGE_MODE === "supabase";
}

export function supabaseConfig(
  env: Record<string, string | undefined> = process.env,
) {
  const url = env.SUPABASE_URL;
  const key = env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase configuration is incomplete");
  const parsed = new URL(url);
  if (
    parsed.protocol !== "https:" &&
    !["127.0.0.1", "localhost"].includes(parsed.hostname)
  )
    throw new Error("Supabase requires HTTPS");
  if (key.startsWith("sb_secret_"))
    throw new Error("Use a publishable key, never a privileged key");
  // Legacy anon JWTs are accepted, but service-role JWTs are never accepted.
  if (key.startsWith("eyJ")) {
    try {
      const payload = JSON.parse(
        Buffer.from(key.split(".")[1], "base64url").toString(),
      );
      if (payload.role !== "anon") throw new Error();
    } catch {
      throw new Error("Use a publishable or legacy anon key");
    }
  }
  return { url, key };
}

export function sameOrigin(request: Request) {
  try {
    const origin = new URL(request.headers.get("origin") ?? "");
    return (
      origin.host ===
        (request.headers.get("host") ?? new URL(request.url).host) &&
      origin.protocol === new URL(request.url).protocol
    );
  } catch {
    return false;
  }
}
