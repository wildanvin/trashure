import { notFound } from "next/navigation";
import { WalletCheck } from "../../wallet-check";

export default function DebugWallet() {
  const localTest =
    process.env.TRASHURE_TESTNET_FUNDING_UI === "1" &&
    /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(process.env.TRASHURE_WALLET_ORIGIN ?? "");
  if (process.env.NODE_ENV === "production" && !localTest) notFound();
  return (
    <section className="mx-auto w-full max-w-xl p-6">
      <h1 className="mb-6 text-3xl font-bold">Test wallet connection</h1>
      <WalletCheck />
    </section>
  );
}
