import {
  type Address,
  type Hex,
  type PublicClient,
  encodeAbiParameters,
  isAddressEqual,
  keccak256,
  parseAbi,
  stringToHex,
  zeroAddress,
} from "viem";
import { hederaTestnet } from "viem/chains";

export const fundingChain = hederaTestnet;
export const legacyVaultAddress = "0x216f4c8b265c558000204c04f3515157fb3da2eb" as const;
export const atomicVaultAddress = "0xac34d9124fde1f647a642a5b20ced75b463f9e9a" as const;
export const vaultAddresses: readonly Address[] = [legacyVaultAddress, atomicVaultAddress];
export const tinybarToRpc = 10_000_000_000n;

export const vaultAbi = parseAbi([
  "function projects(bytes32) view returns (address owner,uint256 available,uint256 reserved,uint256 escrowed,uint256 settled)",
  "function authorizations(bytes32) view returns (address executor,uint256 totalCap,uint256 perCommitCap,uint256 expiry)",
  "function fundedRequests(bytes32) view returns (bytes32 projectId,uint256 maxAmount,uint256 expiry,bytes32 termsHash,uint8 status,bytes32 orderId)",
  "function escrowOrders(bytes32) view returns (bytes32 projectId,bytes32 requestId,address seller,uint256 amount,uint256 expiry,bytes32 termsHash,uint8 status)",
  "function claimablePayments(address seller) view returns (uint256)",
  "function createProject(bytes32 salt) returns (bytes32)",
  "function openFundedProject(bytes32 salt,address executor,uint256 perCommitCap,uint256 expiry) payable returns (bytes32)",
  "function deposit(bytes32 projectId) payable",
  "function authorizeAgent(bytes32 projectId,address executor,uint256 totalCap,uint256 perCommitCap,uint256 expiry)",
  "function revokeAgent(bytes32 projectId)",
  "function withdrawAvailable(bytes32 projectId,uint256 amount)",
  "function cancelRequest(bytes32 requestId)",
  "function expireRequest(bytes32 requestId)",
  "function refundExpiredOrder(bytes32 orderId)",
  "function confirmCollection(bytes32 orderId)",
  "function claimPayment()",
  "function createRequest(bytes32 projectId,bytes32 requestSalt,uint256 maxAmount,uint256 expiry,bytes32 termsHash) returns (bytes32)",
  "function convertRequestToOrder(bytes32 requestId,bytes32 orderSalt,address seller,uint256 amount,uint256 expiry,bytes32 termsHash) returns (bytes32)",
  "event RequestCreated(bytes32 indexed projectId,bytes32 indexed requestId,uint256 maxAmount,uint256 expiry,bytes32 termsHash)",
  "event RequestConverted(bytes32 indexed projectId,bytes32 indexed requestId,bytes32 indexed orderId,uint256 amount,uint256 releasedAmount)",
  "event CollectionConfirmed(bytes32 indexed projectId,bytes32 indexed orderId,address indexed seller,uint256 amount)",
  "event OrderRefunded(bytes32 indexed projectId,bytes32 indexed orderId,uint256 amount)",
  "event PaymentClaimed(address indexed seller,uint256 amount)",
  "error UnknownProject()",
  "error InvalidAmount()",
  "error InsufficientAvailable()",
  "error UnauthorizedExecutor()",
  "error AuthorizationExpired()",
  "error PerCommitCapExceeded()",
  "error TotalCapExceeded()",
  "error RequestAlreadyExists()",
  "error RequestNotActive()",
  "error RequestDeadlinePassed()",
  "error RequestAmountExceeded()",
  "error OrderDeadlinePassed()",
]);

const bytes32 = { type: "bytes32" } as const;
const digest = (value: string) => keccak256(stringToHex(value));
const deriveId = (subject: Hex, salt: Hex) => keccak256(encodeAbiParameters([bytes32, bytes32], [subject, salt]));

export function fundedRequestIds(id: string, owner: Address, packId?: string | null) {
  const projectSalt = digest(`Trashure:project:${packId ?? id}`);
  const requestSalt = digest(`Trashure:request:${id}`);
  const orderSalt = digest(`Trashure:order:${id}`);
  const projectId = keccak256(encodeAbiParameters([{ type: "address" }, bytes32], [owner, projectSalt]));
  return {
    projectSalt,
    projectId,
    requestSalt,
    requestId: deriveId(projectId, requestSalt),
    orderSalt,
    orderId: deriveId(projectId, orderSalt),
  };
}

export function knownVault(address: Address) {
  return vaultAddresses.some(vault => isAddressEqual(address, vault));
}

export async function projectVault(ledger: Pick<PublicClient, "readContract">, projectId: Hex) {
  const [owner] = await ledger.readContract({
    address: legacyVaultAddress,
    abi: vaultAbi,
    functionName: "projects",
    args: [projectId],
  });
  return isAddressEqual(owner, zeroAddress) ? atomicVaultAddress : legacyVaultAddress;
}

export function fundingTerms(vault: Address, parts: string[]) {
  return digest(JSON.stringify(["Trashure", fundingChain.id, vault.toLowerCase(), ...parts]));
}

export function hashscanTransaction(hash: string) {
  return `https://hashscan.io/testnet/transaction/${hash}`;
}
