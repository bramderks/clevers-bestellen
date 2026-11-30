import { NextRequest, NextResponse } from "next/server";

function isPubliekPad(pathname: string) {
  if (
    pathname === "/login" ||
    pathname === "/api/auth/login" ||
    pathname === "/api/auth/logout" ||
    pathname.startsWith("/_next/")
  ) {
    return true;
  }

  // Static assets (including the manifest and service worker) do not need a session.
  return /\\.(?:avif|css|gif|ico|jpe?g|js|json|map|png|svg|txt|webmanifest|webp|woff2?|ttf)$/i.test(pathname);
}

function userIdUitSessie(session: string | undefined, secret: string | undefined): string | null {
  if (!session || !secret) return null;

  const split = session.lastIndexOf(".");
  if (split <= 0) return null;

  const userId = session.slice(0, split);
  const ontvangen = session.slice(split + 1);
  if (!userId || !/^[a-f0-9]{64}$/i.test(ontvangen)) return null;

  try {
    // Middleware runs in the Edge runtime, so use Web Crypto rather than Node crypto.
    return userId;
  } catch {
    return null;
  }
}

async function geldigeHandtekening(session: string, userId: string, secret: string): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const signature = await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(userId),
    );
    const verwacht = Array.from(new Uint8Array(signature), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    const ontvangen = session.slice(session.lastIndexOf(".") + 1);
    if (ontvangen.length !== verwacht.length) return false;

    let verschil = 0;
    for (let i = 0; i < verwacht.length; i++) {
      verschil |= ontvangen.charCodeAt(i) ^ verwacht.charCodeAt(i);
    }
    return verschil === 0;
  } catch {
    return false;
  }
}

function antwoordNietToegestaan(request: NextRequest, status: number, message: string, wisSessie = true) {
  const isApi = request.nextUrl.pathname.startsWith("/api/");
  let response: NextResponse;

  if (isApi) {
    response = NextResponse.json({ success: false, error: message }, { status });
  } else {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    if (status === 403) loginUrl.searchParams.set("toegang", "geweigerd");
    response = NextResponse.redirect(loginUrl);
  }

  if (wisSessie) {
    response.cookies.set({
      name: "clevers_session",
      value: "",
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: new Date(0),
    });
  }

  return response;
}

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (isPubliekPad(pathname)) return NextResponse.next();

  const session = request.cookies.get("clevers_session")?.value;
  const secret = process.env.CLEVERS_BESTELLEN_INTEGRATION_SECRET;
  const baseUrl = process.env.CLEVERS_ERP_BASE_URL?.replace(/\\/+$/, "");

  if (!secret || !baseUrl) {
    return antwoordNietToegestaan(request, 503, "De koppeling met Clevers ERP is tijdelijk niet beschikbaar.", false);
  }

  const userId = userIdUitSessie(session, secret);
  if (!session || !userId || !(await geldigeHandtekening(session, userId, secret))) {
    return antwoordNietToegestaan(request, 401, "Log in met je Clevers ERP-account.");
  }

  try {
    // ERP blijft de centrale bron voor accounts, status en bestelbevoegdheid.
    // Dit wordt voor pagina's én API-routes gecontroleerd, zodat een bestaande
    // sessie direct wordt geblokkeerd wanneer de eigenaar de toestemming intrekt.
    const response = await fetch(
      baseUrl + "/api/integraties/bestellen/auth?userId=" + encodeURIComponent(userId),
      {
        headers: { "x-clevers-integration-secret": secret },
        cache: "no-store",
        signal: AbortSignal.timeout(7000),
      },
    );

    if (response.status === 401 || response.status === 403) {
      return antwoordNietToegestaan(
        request,
        403,
        "Je hebt geen actieve toestemming om de Clevers bestelapp te gebruiken. Vraag de eigenaar om dit in je ERP-werknemersprofiel aan te zetten.",
      );
    }

    if (!response.ok) {
      return antwoordNietToegestaan(request, 503, "De bestelbevoegdheid kan momenteel niet bij Clevers ERP worden gecontroleerd.", false);
    }

    const data = await response.json().catch(() => null);
    if (!data?.gebruiker?.id || data.gebruiker.magBestellen !== true) {
      return antwoordNietToegestaan(
        request,
        403,
        "Je hebt geen toestemming om de Clevers bestelapp te gebruiken. Vraag de eigenaar om dit in je ERP-werknemersprofiel aan te zetten.",
      );
    }

    return NextResponse.next();
  } catch {
    return antwoordNietToegestaan(request, 503, "Clevers ERP is tijdelijk niet bereikbaar. Probeer het opnieuw.", false);
  }
}

export const config = {
  matcher: ["/:path*"],
};
