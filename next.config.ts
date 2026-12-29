import path from "node:path";
import type { NextConfig } from "next";

// Construction pour Cloudflare Workers (npm run cf:build) : le SDK Appwrite est empaqueté avec le fetch natif.
const CF = process.env.CF_BUILD === "1";

const nextConfig: NextConfig = {
  experimental: { serverActions: { bodySizeLimit: "25mb" } },
  serverExternalPackages: CF ? ["exceljs", "@react-pdf/renderer"] : ["node-appwrite", "exceljs", "@react-pdf/renderer"],
  poweredByHeader: false,
  devIndicators: false,
  ...(CF && {
    webpack: (config, { isServer }) => {
      if (isServer) config.resolve.alias = { ...config.resolve.alias, undici: path.resolve(process.cwd(), "cloudflare/undici-shim.mjs") };
      return config;
    },
  }),
};

export default nextConfig;
