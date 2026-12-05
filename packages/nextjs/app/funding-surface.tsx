import { FundingPanelLoader } from "./funding-panel-loader";
import { fundingExecutor, fundingSecret } from "~~/lib/funding/server";

export function FundingSurface({ side, missing }: { side: "buy" | "sell"; missing?: string }) {
  const config = fundingUiConfig();
  if (!config) return null;
  return <FundingPanelLoader side={side} missing={missing} {...config} />;
}

export function fundingUiConfig() {
  const executor = fundingExecutor();
  if (!executor || !fundingSecret()) return undefined;
  return { executor: executor.address, walletEnabled: process.env.TRASHURE_TESTNET_FUNDING_UI === "1" };
}

export function fundingConfigured() {
  return Boolean(fundingUiConfig());
}
