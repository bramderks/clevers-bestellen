import { NextRequest, NextResponse } from "next/server";
import { haalErpGebruiker } from "@/lib/erp-auth";

function vestigingNaam(vestiging: string) {
  if (vestiging === "nijmegen") return "Nijmegen";
  if (vestiging === "roermond") return "Roermond";
  return "";
}

export async function GET(request: NextRequest) {
  const gebruiker = await haalErpGebruiker(request);
  if (!gebruiker) return NextResponse.json({ error: "Niet ingelogd." }, { status: 401 });
  const vestiging = vestigingNaam(request.nextUrl.searchParams.get("vestiging") ?? "");
  if (!vestiging) return NextResponse.json({ error: "Ongeldige vestiging." }, { status: 400 });
  const erpUrl = process.env.CLEVERS_ERP_TELLING_SYNC_URL;
  const geheim = process.env.CLEVERS_TELLING_SYNC_SECRET;
  if (!erpUrl || !geheim) return NextResponse.json({ error: "ERP-minimumvoorraadkoppeling is niet geconfigureerd." }, { status: 503 });
  try {
    const url = new URL(erpUrl);
    url.searchParams.set("vestigingCode", vestiging);
    const response = await fetch(url, { method: "GET", headers: { Authorization: "Bearer " + geheim }, cache: "no-store", signal: AbortSignal.timeout(10000) });
    const data = await response.json().catch(() => null);
    if (!response.ok) return NextResponse.json({ error: data?.fout ?? `ERP gaf HTTP ${response.status}.` }, { status: response.status });
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("ERP-minimumvoorraden ophalen mislukt:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "ERP-minimumvoorraden ophalen mislukt." }, { status: 502 });
  }
}