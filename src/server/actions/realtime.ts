"use server";
import { getCurrentUser, currentAccessToken } from "../auth";

/** Jeton de la session (Supabase Auth) pour écouter le temps réel avec SES droits (règles RLS). */
export async function realtimeJwtAction(): Promise<string | null> {
  if (!(await getCurrentUser())) return null;
  return currentAccessToken();
}
