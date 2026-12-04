export type DiscoveryPlan = {
  kind: "complete" | "assembly";
  items: { id: string; title: string; price: number; role: string }[];
  total: number;
  missing: string[];
};
