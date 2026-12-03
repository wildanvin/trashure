import { WalletCheck } from "./wallet-check";
import scaffoldConfig from "~~/scaffold.config";

export default function Home() {
  return (
    <section className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-5 py-12 sm:px-8">
      <p className="mb-3 text-sm font-medium text-base-content/70">{scaffoldConfig.targetNetworks[0].name}</p>
      <h1 className="m-0 text-5xl font-bold tracking-tight sm:text-6xl">Trashure</h1>
      <p className="mt-4 text-lg">One person&apos;s trash is another&apos;s treasure.</p>
      <details className="mt-6 border-t border-base-300 pt-3">
        <summary className="min-h-11 cursor-pointer py-3 font-medium">Test wallet connection</summary>
        <WalletCheck />
      </details>
    </section>
  );
}
