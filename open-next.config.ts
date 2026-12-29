import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Configuration Cloudflare (OpenNext). Le cache de données Next.js n'est pas persisté pour l'instant :
// les données de référence sont relues à chaque requête (comportement sûr, un peu plus de lectures Appwrite).
export default defineCloudflareConfig({});
