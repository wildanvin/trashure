export const sketchShapes = ["panel", "stand", "basket", "fabric", "rod", "lamp", "pot", "disc"] as const;
export const gettyExampleBudget = "0.006";

export type BuildSketch = {
  parts: { item: number; shape: (typeof sketchShapes)[number]; column: number; row: number }[];
  join?: [number, number];
};

export type DiscoveryPlan = {
  kind: "complete" | "assembly";
  items: { id: string; title: string; price: number; role: string }[];
  total: number;
  missing: string[];
  idea?: string;
  steps: string[];
  sketches?: (BuildSketch | null)[];
  tools: string[];
  checks: string[];
};
