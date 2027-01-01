import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { GeistMono } from "geist/font/mono";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
import { Toaster } from "sonner";
import "./globals.css";
import { SwRegister } from "@/components/sw-register";

export const metadata: Metadata = {
  title: { default: "ICC BFC Finance", template: "%s · ICC BFC Finance" },
  description: "Gestion financière des églises Impact Centre Chrétien — Bourgogne-Franche-Comté",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "ICC Finances", statusBarStyle: "default" },
  icons: { icon: "/icon.svg", apple: "/icons/apple-touch-icon.png" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#5B3CC4",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={`${inter.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('icc-theme');if(t)document.documentElement.dataset.theme=t}catch(e){}`,
          }}
        />
        {/* Mesure d'audience AO Cockpit (sans cookie) */}
        <script defer src="https://ao-solutions-digital.hassouens.workers.dev/t.js" data-site="finances-icc" />
      </head>
      <body>
        {children}
        <SwRegister />
        <Toaster position="top-center" richColors closeButton toastOptions={{ style: { borderRadius: 8, fontFamily: "var(--font-inter)" } }} />
      </body>
    </html>
  );
}
