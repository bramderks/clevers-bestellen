"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import type { Vestiging } from "@/types";
import { producten } from "@/data/producten";
import TelCategorie from "./TelCategorie";
import ControlePagina from "./ControlePagina";
import SpeciaalsmakenTeller from "./SpeciaalsmakenTeller";
import TelHeader from "@/components/tellen/TelHeader";
import TelNavigatie from "@/components/tellen/TelNavigatie";
import { berekenBestelling } from "@/modules/bestelling/services/bestelEngine";
import { getControleBestelling } from "@/lib/tellen/getControleBestelling";
import { getStappen } from "@/lib/tellen/getStappen";
import { opslaanBestelling } from "@/lib/tellen/opslaanBestelling";

interface Props { vestiging: Vestiging; }
interface ErpProduct { naam: string; categorie: string; bakInhoud: number; seizoen: string; actief: boolean; minimumVoorraad: number | null; }

function normaliseerNaam(waarde: string) { return waarde.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("nl-NL").replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim(); }

export default function TelForm({ vestiging }: Props) {
  const router = useRouter();
  const stappen = useMemo(() => getStappen(vestiging), [vestiging]);
  const [telling, setTelling] = useState<Record<string, number>>({});
  const [stap, setStap] = useState(0);
  const [medewerker, setMedewerker] = useState("");
  const [opmerking, setOpmerking] = useState("");
  const [opslaanBezig, setOpslaanBezig] = useState(false);
  const [gebruikerLaden, setGebruikerLaden] = useState(true);
  const [minimumenLaden, setMinimumenLaden] = useState(true);
  const [minimumenFout, setMinimumenFout] = useState("");
  const [erpProducten, setErpProducten] = useState<ErpProduct[]>([]);

  useEffect(() => {
    let actief = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) {
          router.replace("/login?next=%2Ftellen");
          return;
        }
        const data = await response.json();
        if (actief && data.gebruiker?.naam) setMedewerker(data.gebruiker.naam);
        if (actief) setGebruikerLaden(false);
      })
      .catch(() => {
        if (actief) router.replace("/login?next=%2Ftellen");
      });
    return () => { actief = false; };
  }, [router]);

  useEffect(() => {
    let actief = true;
    setMinimumenLaden(true);
    setMinimumenFout("");
    setErpProducten([]);
    fetch(`/api/integraties/erp-voorraad?vestiging=${encodeURIComponent(vestiging)}`, { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Minimumvoorraden konden niet uit het ERP worden opgehaald.");
        const catalogus: ErpProduct[] = Array.isArray(data.producten) ? data.producten : [];
        if (actief) setErpProducten(catalogus);
      })
      .catch((error) => { if (actief) setMinimumenFout(error instanceof Error ? error.message : "Minimumvoorraden ophalen mislukt."); })
      .finally(() => { if (actief) setMinimumenLaden(false); });
    return () => { actief = false; };
  }, [vestiging]);

  const productenVoorVestiging = useMemo(() => {
    const reguliereErpProducten = erpProducten.filter((product) => product.categorie === "Schepijs");
    const speciaalMinimum = erpProducten
      .filter((product) => product.categorie === "Speciaal ijs" && product.actief)
      .reduce((totaal, product) => totaal + Math.max(0, Number(product.minimumVoorraad ?? 0)), 0);

    const bestaandeProducten = producten.map((product) => {
      const namen = [product.naam, ...(product.alternatieveNamen ?? [])].map(normaliseerNaam);
      const match = erpProducten.find((item) => namen.includes(normaliseerNaam(item.naam)));
      if (product.id === "speciaalsmaken") {
        return {
          ...product,
          actief: erpProducten.some((item) => item.categorie === "Speciaal ijs" && item.actief),
          buffers: { ...product.buffers, [vestiging]: speciaalMinimum },
        };
      }
      if (!match) return product;
      return {
        ...product,
        naam: match.naam,
        actief: match.actief,
        buffers: { ...product.buffers, [vestiging]: Number(match.minimumVoorraad ?? 0) },
      };
    });

    const bekendeNamen = new Set(producten.flatMap((product) =>
      [product.naam, ...(product.alternatieveNamen ?? [])].map(normaliseerNaam),
    ));
    const nieuweSmaken = reguliereErpProducten
      .filter((product) => product.actief && !bekendeNamen.has(normaliseerNaam(product.naam)))
      .map((product, index) => ({
        id: `erp-${normaliseerNaam(product.naam).replace(/\\s+/g, "-")}`,
        naam: product.naam,
        categorie: "ijs" as const,
        telCategorie: "zachtlopers" as const,
        bestelBij: "ijskeuken" as const,
        bestelGroep: "ijs" as const,
        buffers: { roermond: Number(product.minimumVoorraad ?? 1), nijmegen: Number(product.minimumVoorraad ?? 1) },
        volgorde: 500 + index,
        actief: true,
        alternatieveNamen: [product.naam],
      }));
    return [...bestaandeProducten, ...nieuweSmaken];
  }, [erpProducten, vestiging]);

  function wijzig(id: string, waarde: number) {
    setTelling((vorige) => ({ ...vorige, [id]: waarde }));
  }

  const artikelen = useMemo(
    () => productenVoorVestiging.map((product) => ({
      id: product.id,
      naam: product.naam,
      aantal: telling[product.id] ?? 0,
    })),
    [telling, productenVoorVestiging],
  );

  const advies = useMemo(
    () => berekenBestelling(artikelen, productenVoorVestiging, vestiging),
    [artikelen, productenVoorVestiging, vestiging],
  );

  const controleBestelling = useMemo(
    () => getControleBestelling(advies, vestiging),
    [advies, vestiging],
  );

  const controleStap = stap === stappen.length;
  const huidigeStap = controleStap ? null : stappen[stap];
  const huidigeProducten = controleStap || huidigeStap?.key === "speciaalsmaken"
    ? []
    : (vestiging === "nijmegen"
      ? productenVoorVestiging.filter((product) => huidigeStap?.key === "regulier" ? product.categorie === "ijs" && product.telCategorie !== "speciaalsmaken" : product.categorie === "drooggoed")
      : productenVoorVestiging.filter((product) => product.telCategorie === huidigeStap?.key))
      .filter((product) => product.actief)
      .sort((a, b) => a.volgorde - b.volgorde);

  function volgende() {
    if (stap < stappen.length) setStap((s) => s + 1);
  }

  function vorige() {
    if (stap > 0) setStap((s) => s - 1);
  }

  async function opslaan() {
    if (opslaanBezig) return;
    if (minimumenLaden || minimumenFout) { alert(minimumenFout || "Minimumvoorraden worden nog uit het ERP opgehaald."); return; }

    if (!medewerker.trim()) {
      alert("Vul de naam van de medewerker in.");
      return;
    }

    setOpslaanBezig(true);

    try {
      await opslaanBestelling({ vestiging, medewerker, opmerking, advies });
      alert("✅ Telling opgeslagen in het ERP en verzonden per mail.");
      router.push("/tellen");
      router.refresh();
    } catch (error) {
      alert(error instanceof Error ? error.message : "Er is iets misgegaan.");
    } finally {
      setOpslaanBezig(false);
    }
  }

  return (
    <div className="space-y-6">
      {gebruikerLaden || minimumenLaden ? (
        <div className="rounded-xl border bg-white p-8 text-center text-slate-600">{gebruikerLaden ? "Gebruikersgegevens ophalen uit Clevers ERP..." : "Minimumvoorraden ophalen uit Clevers ERP..."}</div>
      ) : <>
      {minimumenFout && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">De minimumvoorraden konden niet uit het ERP worden geladen. De getoonde besteladviezen zijn niet betrouwbaar en opslaan is geblokkeerd. {minimumenFout}</div>}
      <TelHeader
        vestiging={vestiging}
        medewerker={medewerker}
        stap={stap}
        totaalStappen={stappen.length}
        controleStap={controleStap}
      />

      {!controleStap ? (
        huidigeStap?.key === "speciaalsmaken" ? (
          <SpeciaalsmakenTeller
            waarde={telling.speciaalsmaken ?? 0}
            onChange={(waarde) => wijzig("speciaalsmaken", waarde)}
            slagroom={telling.slagroom ?? 0}
            onSlagroomChange={(waarde) => wijzig("slagroom", waarde)}
            minimumSpeciaalsmaken={productenVoorVestiging.find((product) => product.id === "speciaalsmaken")?.buffers[vestiging] ?? 0}
            minimumSlagroom={productenVoorVestiging.find((product) => product.id === "slagroom")?.buffers[vestiging] ?? 0}
          />
        ) : (
          <TelCategorie
            titel={huidigeStap!.titel}
            producten={huidigeProducten}
            telling={telling}
            vestiging={vestiging}
            onChange={wijzig}
          />
        )
      ) : (
        <ControlePagina
          controleBestelling={controleBestelling}
          opmerking={opmerking}
          setOpmerking={setOpmerking}
        />
      )}

      <TelNavigatie
        stap={stap}
        totaalStappen={stappen.length}
        controleStap={controleStap}
        opslaanBezig={opslaanBezig}
        onVorige={vorige}
        onVolgende={volgende}
        onOpslaan={opslaan}
      />
      </>}
    </div>
  );
}