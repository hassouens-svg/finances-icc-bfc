import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth";
import { AuthShell } from "./auth-shell";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/app");
  return (
    <AuthShell>
      <h1 className="text-[28px] font-semibold tracking-tight">Bon retour 👋</h1>
      <div className="mb-8" />
      <LoginForm />
    </AuthShell>
  );
}
