"use client";

import type { ControleBestelling, TelCategorie } from "@/types";

interface Props {
  controleBestelling: ControleBestelling;
  opmerking: string;
  setOpmerking: (waarde: string) => void;
}

const GROEPEN: { key: TelCategorie; titel: string; kleur: string }[] = [
  { key: "ijs", titel: "🍦 IJs", kleur: "bg-blue-700" },
  { key: "speciaal-ijs", titel: "⭐ Speciaal ijs", kleur: "bg-amber-500" },
  { key: "slagroom", titel: "🥛 Slagroom", kleur: "bg-sky-600" },
  { key: "softijs", titel: "🍦 Softijs", kleur: "bg-violet-700" },
  { key: "drooggoed", titel: "📦 Drooggoed", kleur: "bg-emerald-700" },
];

function Blok({
  titel,
  kleur,
  regels,
}: {
  titel: string;
  kleur: string;
  regels: { product: { id: string; naam: string }; bestellen: number }[];
}) {
  const totaal = regels.reduce((sum, regel) => sum + regel.bestellen, 0);
  return (
    <section className="overflow-hidden rounded-xl border bg-white">
      <div className={`border-b px-5 py-3 font-semibold text-white ${kleur}`}>{titel}</div>
      {regels.length === 0 ? (
        <p className="px-5 py-4 text-sm text-slate-500">Geen actieve producten in deze groep.</p>
      ) : (
        <div>
          {regels.map((regel) => (
            <div key={regel.product.id} className="flex items-center justify-between border-b px-5 py-3 last:border-b-0">
              <span>{regel.product.naam}</span>
              <span className="font-semibold">{regel.bestellen}</span>
            </div>
          ))}
        </div>
      )}
      <div className="flex justify-between border-t bg-slate-50 px-5 py-3 font-bold">
        <span>Totaal te bestellen</span>
        <span>{totaal}</span>
      </div>
    </section>
  );
}

export default function ControlePagina({ controleBestelling, opmerking, setOpmerking }: Props) {
  return (
    <div className="space-y-6">
      {GROEPEN.map((groep) => (
        <Blok
          key={groep.key}
          titel={groep.titel}
          kleur={groep.kleur}
          regels={controleBestelling.perHoofdgroep[groep.key]}
        />
      ))}
      <section className="rounded-xl border bg-white p-5">
        <label className="mb-2 block font-semibold">Opmerking</label>
        <textarea
          rows={4}
          value={opmerking}
          onChange={(e) => setOpmerking(e.target.value)}
          className="w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-blue-600"
          placeholder="Eventuele opmerking..."
        />
      </section>
    </div>
  );
}