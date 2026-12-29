/**
 * Crée (ou promeut) un super administrateur.
 * Usage : npm run create-superadmin -- email@exemple.fr "Prénom Nom" [motDePasse]
 * Sans mot de passe, un mot de passe provisoire est généré et affiché une seule fois.
 */
import "dotenv/config";
import { Client, Users, ID, Query } from "../src/lib/sb/compat";
import { randomBytes } from "node:crypto";

// Le mot de passe peut venir de la variable SUPERADMIN_PASSWORD (il n'est alors jamais affiché)
const [email, name = "Super administrateur", argPwd] = process.argv.slice(2);
const given = process.env.SUPERADMIN_PASSWORD || argPwd;
if (!email) { console.error("Usage : npm run create-superadmin -- email \"Nom\" [motDePasse]"); process.exit(1); }
const users = new Users(new Client().setEndpoint(process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT!).setProject(process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID!).setKey(process.env.APPWRITE_API_KEY!));
const password = given ?? `ICC-${randomBytes(6).toString("base64url")}-${new Date().getFullYear()}!`;

(async () => {
  const existing = (await users.list({ queries: [Query.equal("email", email.toLowerCase()), Query.limit(1)] })).users[0];
  const u = existing ?? (await users.create({ userId: ID.unique(), email: email.toLowerCase(), password, name }));
  if (existing) { await users.updatePassword({ userId: u.$id, password }); if (name) await users.updateName({ userId: u.$id, name }); }
  await users.updateEmailVerification({ userId: u.$id, emailVerification: true });
  await users.updateStatus({ userId: u.$id, status: true });
  await users.updateLabels({ userId: u.$id, labels: [...new Set([...(u.labels ?? []), "superadmin"])] });
  console.log(`✅ Super administrateur prêt : ${email}`);
  if (!given) console.log(`   Mot de passe provisoire : ${password}  (à changer dans « Mon compte » après la première connexion)`);
  else console.log("   Mot de passe : celui fourni (non affiché)");
})().catch((e) => { console.error("❌", e?.message ?? e); process.exit(1); });
