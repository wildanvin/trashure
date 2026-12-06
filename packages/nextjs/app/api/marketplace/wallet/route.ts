import { NextResponse } from "next/server";
import { type Address, type Hex, getAddress, isAddress, isAddressEqual, recoverMessageAddress } from "viem";
import { atomicVaultAddress, fundingChain } from "~~/lib/funding/protocol";
import { fundingExecutor, fundingSecret, walletOutcome } from "~~/lib/funding/server";
import { listingIdPattern, marketplaceClient } from "~~/lib/marketplace";

type Challenge = { nonce: string; address: Address; expires: number; identity: string };

function walletMessage(origin: string, challenge: Challenge) {
  return [
    "Trashure wallet ownership",
    origin,
    `Hedera Testnet (${fundingChain.id})`,
    `Wallet ${getAddress(challenge.address)}`,
    `Session ${challenge.identity}`,
    `Nonce ${challenge.nonce}`,
    `Expires ${new Date(challenge.expires * 1000).toISOString()}`,
    "This signature links your wallet and does not authorize spending.",
  ].join("\n");
}

export async function GET() {
  const executor = fundingExecutor();
  if (!executor || !fundingSecret()) return new Response(null, { status: 503 });
  return NextResponse.json({ executor: executor.address, chainId: fundingChain.id, vault: atomicVaultAddress });
}

export async function POST(request: Request) {
  const secret = fundingSecret();
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) return NextResponse.json({ error: "Session required." }, { status: 401 });
  if (!secret) return NextResponse.json({ error: "Wallet verification is unavailable." }, { status: 503 });

  const origin = process.env.TRASHURE_WALLET_ORIGIN || "https://trashure-nine.vercel.app";
  if (request.headers.get("origin") !== origin) return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  const raw = await request.text();
  if (raw.length > 2048) return new Response(null, { status: 400 });
  let input;
  try {
    input = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 400 });
  }

  try {
    const client = marketplaceClient(token);
    if (
      input?.action === "reconcile" &&
      typeof input.id === "string" &&
      listingIdPattern.test(input.id) &&
      (input.outcome === "cancelled" || input.outcome === "settled")
    ) {
      const result = await client.rpc("funding_context");
      const request = result.data?.requests.find(
        (item: { id: string; mine: boolean }) => item.id === input.id && item.mine,
      );
      if (!request?.buyerWallet || !isAddress(request.buyerWallet)) return new Response(null, { status: 404 });
      if (!(await walletOutcome(input.id, request.buyerWallet, input.outcome, request.packId)))
        return new Response(null, { status: 409 });
      const recorded = await client.rpc("record_wallet_outcome", {
        p_id: input.id,
        p_outcome: input.outcome,
        p_secret: secret,
      });
      return new Response(null, { status: recorded.error ? 409 : 204 });
    }
    if (input?.action === "issue" && typeof input.address === "string" && isAddress(input.address)) {
      const result = await client.rpc("wallet_link", { p_action: "issue", p_address: input.address.toLowerCase() });
      if (!result.data || result.error)
        return NextResponse.json({ error: "Could not start wallet verification." }, { status: 409 });
      const challenge: Challenge = result.data;
      return NextResponse.json({ nonce: challenge.nonce, message: walletMessage(origin, challenge) });
    }

    if (
      input?.action === "confirm" &&
      typeof input.nonce === "string" &&
      listingIdPattern.test(input.nonce) &&
      typeof input.signature === "string" &&
      /^0x[\da-fA-F]{130}$/.test(input.signature)
    ) {
      const result = await client.rpc("wallet_link", { p_action: "read", p_nonce: input.nonce });
      if (!result.data || result.error)
        return NextResponse.json({ error: "Wallet challenge has expired." }, { status: 409 });
      const challenge: Challenge = result.data;
      const signer = await recoverMessageAddress({
        message: walletMessage(origin, challenge),
        signature: input.signature as Hex,
      });
      if (!isAddressEqual(signer, challenge.address)) {
        return NextResponse.json({ error: "The signature did not match the wallet." }, { status: 403 });
      }
      const confirmed = await client.rpc("wallet_link", {
        p_action: "confirm",
        p_nonce: challenge.nonce,
        p_secret: secret,
      });
      if (confirmed.error) return NextResponse.json({ error: "Could not save the wallet." }, { status: 409 });
      return NextResponse.json({ wallet: challenge.address });
    }
    return new Response(null, { status: 400 });
  } catch {
    return NextResponse.json({ error: "Wallet verification did not complete." }, { status: 503 });
  }
}
