import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { SESSION_COOKIE, REFRESH_COOKIE, IDENTITY_COOKIE, type AppwriteUser } from "@/lib/appwrite/server";
import { Users, verifyAccessToken, type AuthSession } from "@/lib/sb/compat";

const cookieOpts = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
};
const LONG = 60 * 60 * 24 * 30; // 30 jours : le jeton de renouvellement garde la session ouverte

/** Enregistre la session Supabase (jeton d'accès + jeton de renouvellement). */
export async function setSessionCookies(s: AuthSession) {
  const store = await cookies();
  store.set(SESSION_COOKIE, s.access_token, { ...cookieOpts, maxAge: LONG });
  store.set(REFRESH_COOKIE, s.refresh_token, { ...cookieOpts, maxAge: LONG });
  store.delete(IDENTITY_COOKIE);
}

export async function clearSessionCookies() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  store.delete(REFRESH_COOKIE);
  store.delete(IDENTITY_COOKIE);
}

/** Jeton d'accès de la session courante (pour le temps réel). */
export async function currentAccessToken() {
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null;
}

/**
 * Utilisateur courant : la signature du jeton d'accès est vérifiée avec les clés publiques du projet, puis le compte
 * est relu (un compte supprimé ou suspendu est déconnecté). Le middleware renouvelle le jeton avant expiration.
 */
export const getCurrentUser = cache(async (): Promise<AppwriteUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const claims = await verifyAccessToken(token);
  if (!claims) return null;
  try {
    const u = await new Users().get({ userId: claims.sub });
    return u.status ? u : null; // compte suspendu → plus d'accès
  } catch {
    return null; // compte supprimé
  }
});
