"use client";

import dynamic from "next/dynamic";

export const FundingPanelLoader = dynamic(() => import("./funding-panel").then(mod => mod.FundingPanel), {
  ssr: false,
});
