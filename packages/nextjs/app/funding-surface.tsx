import { FundingPanelLoader } from "./funding-panel-loader";
import { fundingExecutor, fundingSecret } from "~~/lib/funding/server";

export function FundingSurface({
  side,
  missing,
  focusPack,
}: {
  side: "buy" | "sell";
  missing?: string;
  focusPack?: string;
}) {
  const config = fundingUiConfig();
  if (!config) return null;
  return <FundingPanelLoader side={side} missing={missing} focusPack={focusPack} {...config} />;
}

export function fundingUiConfig() {
  const executor = fundingExecutor();
  if (!executor || !fundingSecret()) return undefined;
  return { executor: executor.address, walletEnabled: process.env.TRASHURE_TESTNET_FUNDING_UI === "1" };
}
