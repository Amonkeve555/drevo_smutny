/** The part of the Supabase client this helper needs, so the proxy and server code share it. */
type AuthClient = {
  auth: {
    getClaims(): Promise<{
      data: { claims: Record<string, unknown> } | null;
      error: unknown;
    }>;
  };
};
export type VerifiedUser = { id: string; email: string | null };

/**
 * Signed-in, non-anonymous user from the session cookie.
 *
 * getClaims verifies the access token's signature locally with the project's
 * cached public keys, so a page or API request no longer waits for a round trip
 * to Supabase Auth (getUser did one on every call, several times per request).
 * Expired tokens are still refreshed through the cookie session. With a legacy
 * shared-secret key the library falls back to getUser, so nothing gets weaker.
 * A session revoked elsewhere stays usable until its token expires (1 hour by
 * default), the same window the database (PostgREST/RLS) already allows.
 */
export async function verifiedUser(
  client: AuthClient,
): Promise<VerifiedUser | null> {
  try {
    const { data, error } = await client.auth.getClaims();
    const claims = data?.claims;
    if (error || !claims || typeof claims.sub !== "string" || !claims.sub)
      return null;
    if (claims.is_anonymous === true || claims.role !== "authenticated")
      return null;
    return {
      id: claims.sub,
      email: typeof claims.email === "string" ? claims.email : null,
    };
  } catch {
    return null;
  }
}
