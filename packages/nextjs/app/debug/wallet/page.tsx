import { notFound } from "next/navigation";
import { WalletCheck } from "../../wallet-check";

export default function DebugWallet() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <section className="mx-auto w-full max-w-xl p-6">
      <h1 className="mb-6 text-3xl font-bold">Test wallet connection</h1>
      <WalletCheck />
    </section>
  );
}
