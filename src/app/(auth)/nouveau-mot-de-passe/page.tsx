import { redirect } from "next/navigation";
import { AuthShell } from "../auth-shell";
import { FirstPasswordForm } from "../password-form";
import { getCurrentUser } from "@/server/auth";

export const dynamic = "force-dynamic";

export default async function Page() {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  if (!user.prefs?.mustChangePassword) redirect("/app");
  return (
    <AuthShell>
      <h1 className="text-[26px] font-semibold tracking-tight">Choisissez votre mot de passe</h1>
      <p className="mb-8 mt-2 text-[14px] text-muted">Bonjour {user.name || user.email}. Remplacez le mot de passe qui vous a été transmis.</p>
      <FirstPasswordForm />
    </AuthShell>
  );
}
