import type {
  BestelAdvies,
  BestelRegel,
  ControleBestelling,
  Product,
  TelCategorie,
  Vestiging,
} from "@/types";

const GROEPEN: TelCategorie[] = ["ijs", "speciaal-ijs", "slagroom", "softijs", "drooggoed"];

function maakRegel(advies: BestelAdvies): BestelRegel {
  const product: Product = {
    id: advies.id,
    naam: advies.naam,
    categorie: advies.categorie,
    telCategorie: advies.telCategorie,
    bestelBij: advies.bestelBij,
    bestelGroep: advies.bestelGroep,
    buffers: { roermond: advies.minimumVoorraad, nijmegen: advies.minimumVoorraad },
    volgorde: advies.volgorde,
    actief: true,
    alternatieveNamen: advies.alternatieveNamen ?? [],
  };
  return {
    product,
    geteld: advies.geteld,
    minimumVoorraad: advies.minimumVoorraad,
    bestellen: advies.bestellen,
  };
}

export function getControleBestelling(advies: BestelAdvies[], _vestiging: Vestiging): ControleBestelling {
  const perHoofdgroep = Object.fromEntries(
    GROEPEN.map((groep) => [groep, [] as BestelRegel[]]),
  ) as Record<TelCategorie, BestelRegel[]>;

  const alleRegels = advies.map(maakRegel);
  for (const regel of alleRegels) perHoofdgroep[regel.product.telCategorie].push(regel);

  const ijsBestelling = alleRegels.filter((regel) => regel.product.bestelGroep === "ijs");
  const drooggoedBestelling = alleRegels.filter((regel) => regel.product.bestelGroep === "drooggoed");

  return {
    ijsBestelling,
    speciaalsmaken: null,
    slagroom: null,
    drooggoedBestelling,
    perHoofdgroep,
    totaalIJs: ijsBestelling.reduce((totaal, regel) => totaal + regel.bestellen, 0),
    totaalDrooggoed: drooggoedBestelling.reduce((totaal, regel) => totaal + regel.bestellen, 0),
  };
}