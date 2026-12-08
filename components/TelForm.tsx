"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import type { Vestiging } from "@/types";
import TelCategorie from "./TelCategorie";
import ControlePagina from "./ControlePagina";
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
        if (catalogus.length === 0) throw new Error("Het ERP heeft geen producten teruggegeven voor deze vestiging.");
        if (actief) setErpProducten(catalogus);
      })
      .catch((error) => { if (actief) setMinimumenFout(error instanceof Error ? error.message : "Minimumvoorraden ophalen mislukt."); })
      .finally(() => { if (actief) setMinimumenLaden(false); });
    return () => { actief = false; };
  }, [vestiging]);

  const productenVoorVestiging = useMemo(() => {
    const groepen: Record<string, "ijs" | "speciaal-ijs" | "slagroom" | "softijs" | "drooggoed"> = {
      "IJs": "ijs",
      "Speciaal ijs": "speciaal-ijs",
      "Slagroom": "slagroom",
      "Softijs": "softijs",
      "Drooggoed": "drooggoed",
    };

    return erpProducten
      .filter((product) => product.actief)
      .map((product, index) => {
        const telCategorie = groepen[product.categorie];
        if (!telCategorie) return null;
        const isDrooggoed = telCategorie === "drooggoed" || telCategorie === "softijs";
        const id = `erp-${normaliseerNaam(product.naam).replace(/\s+/g, "-")}`;
        return {
          id,
          naam: product.naam,
          categorie: isDrooggoed ? "drooggoed" as const : "ijs" as const,
          telCategorie,
          bestelBij: "ijskeuken" as const,
          bestelGroep: isDrooggoed ? "drooggoed" as const : "ijs" as const,
          buffers: {
            roermond: Number(product.minimumVoorraad ?? 0),
            nijmegen: Number(product.minimumVoorraad ?? 0),
          },
          volgorde: index,
          actief: true,
          alternatieveNamen: [product.naam],
        };
      })
      .filter((product): product is NonNullable<typeof product> => product !== null);
  }, [erpProducten]);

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
  const huidigeProducten = controleStap
    ? []
    : productenVoorVestiging
      .filter((product) => product.telCategorie === huidigeStap?.key)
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
        <TelCategorie
          titel={huidigeStap!.titel}
          producten={huidigeProducten}
          telling={telling}
          vestiging={vestiging}
          onChange={wijzig}
        />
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