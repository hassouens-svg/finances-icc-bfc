/**
 * Circuit par défaut : le trésorier général valide toutes les dépenses (le pasteur est seulement informé).
 * Archive les circuits régionaux actifs (conservés, pas supprimés) et crée « Toutes les dépenses ».
 * Idempotent. Usage : npm run circuit:tresorier-general
 */
import "dotenv/config";
import { Client, TablesDB, Query, ID } from "../src/lib/sb/compat";
import { DATABASE_ID, REGION } from "../src/lib/schema";
import { regionPermissions } from "../src/lib/perms";

const client = new Client().setEndpoint(process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT!).setProject(process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID!).setKey(process.env.APPWRITE_API_KEY!);
const db = new TablesDB(client);
const NAME = "Toutes les dépenses";

(async () => {
  const rows = (await db.listRows({ databaseId: DATABASE_ID, tableId: "approval_workflows", queries: [Query.equal("churchId", REGION), Query.equal("archived", false), Query.limit(100)] })).rows as unknown as { $id: string; name: string; stepRoles: string[] }[];
  const done = rows.find((r) => r.name === NAME && r.stepRoles.length === 1 && r.stepRoles[0] === "general_treasurer");
  for (const r of rows) {
    if (done && r.$id === done.$id) continue;
    await db.updateRow({ databaseId: DATABASE_ID, tableId: "approval_workflows", rowId: r.$id, data: { archived: true, active: false } });
    console.log(`  archivé : ${r.name} (${r.stepRoles.join(" → ")})`);
  }
  if (!done) {
    await db.createRow({ databaseId: DATABASE_ID, tableId: "approval_workflows", rowId: ID.unique(), permissions: regionPermissions(),
      data: { churchId: REGION, name: NAME, minCents: 0, maxCents: null, stepRoles: ["general_treasurer"], stepDelaysHours: [72], categoryIds: [], priority: 0, active: true, archived: false } });
    console.log(`  créé : ${NAME} (trésorier général)`);
  }
  console.log("✅ Circuit : le trésorier général valide toutes les dépenses.");
})().catch((e) => { console.error("❌", e?.message ?? e); process.exit(1); });
