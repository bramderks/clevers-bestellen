import type { TelCategorie, Vestiging } from "@/types";

export interface TelStap {
  key: TelCategorie;
  titel: string;
}

const STAPPEN: TelStap[] = [
  { key: "ijs", titel: "IJs" },
  { key: "speciaal-ijs", titel: "Speciaal ijs" },
  { key: "slagroom", titel: "Slagroom" },
  { key: "softijs", titel: "Softijs" },
  { key: "drooggoed", titel: "Drooggoed" },
];

export function getStappen(_vestiging: Vestiging): TelStap[] {
  return STAPPEN;
}