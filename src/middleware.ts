import { NextResponse, type NextRequest } from "next/server";

const ACCESS = "icc_s";
const REFRESH = "icc_r";

/** Date d'expiration (secondes) d'un jeton d'accès Supabase, sans vérification (la vérification se fait côté serveur). */
function expOf(token: string | undefined) {
  if (!token) return 0;
  try {
    const p = token.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/");
    return Number(JSON.parse(atob(p.padEnd(p.length + ((4 - (p.length % 4)) % 4), "="))).exp) || 0;
  } catch {
    return 0;
  }
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/dev") && process.env.NODE_ENV === "production" && process.env.ENABLE_STYLEGUIDE !== "true") {
    return NextResponse.rewrite(new URL("/404", req.url));
  }
  const access = req.cookies.get(ACCESS)?.value;
  const refresh = req.cookies.get(REFRESH)?.value;
  const toLogin = () => {
    const url = req.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  };
  if (!refresh) return pathname.startsWith("/app") ? toLogin() : NextResponse.next();

  // Renouvelle la session 2 minutes avant l'expiration du jeton d'accès (1 h)
  if (expOf(access) - Date.now() / 1000 > 120) return NextResponse.next();
  const base = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
  try {
    const r = await fetch(`${base}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: { apikey: process.env.SUPABASE_SECRET_KEY || "", "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refresh }),
      cache: "no-store",
    });
    if (!r.ok) throw new Error(String(r.status));
    const s = (await r.json()) as { access_token: string; refresh_token: string };
    // la page demandée voit déjà les nouveaux jetons
    req.cookies.set(ACCESS, s.access_token);
    req.cookies.set(REFRESH, s.refresh_token);
    const res = NextResponse.next({ request: { headers: req.headers } });
    const opts = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: 60 * 60 * 24 * 30 };
    res.cookies.set(ACCESS, s.access_token, opts);
    res.cookies.set(REFRESH, s.refresh_token, opts);
    return res;
  } catch {
    if (!pathname.startsWith("/app")) return NextResponse.next();
    const res = toLogin();
    res.cookies.delete(ACCESS);
    res.cookies.delete(REFRESH);
    return res;
  }
}

// Toutes les pages (pas les fichiers statiques) : la session est renouvelée aussi pendant les actions
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|icons|brand|guide|manifest).*)"] };
