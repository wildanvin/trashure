# Playground Lessons

Separate project:
~/projects/hackatons/hedera-playground

Validated by user:

- WSL Ubuntu, NVM, Node 22.23.5, npm 10.9.9.
- Scaffold HBAR Next.js/Hardhat npm workspaces.
- Local Hardhat chain and Solidity compilation.
- Sample HederaToken and HtsTokenCreator deployment.
- Next.js frontend, local contract reads and wallet funding.
- Encrypted deployer credentials.
- Public Hedera testnet contract deployment.
- MetaMask external signing and HashScan SUCCESS.

Commands:

nvm use 22
npm run hardhat:chain
npm run hardhat:deploy -- --network localhost
npm run next:dev
npm run hardhat:account:generate
npm run hardhat:deploy -- --network hederaTestnet

Check actual generated scripts before use.

## Troubleshooting

WSL accidentally used Windows npm/npx.
Fix: nvm use 22, hash -r, verify executable paths.

Missing @x402/evm/upto/client via Coinbase SDK and wagmi.
Inspect npm ls and peer dependency versions.
User resolved it; exact installed versions not captured.

scaffold.config.ts controls frontend target network.
Local: hederaLocalFork.
Public: chains.hederaTestnet only.
Disable burner wallet for deployed Trashure.

MetaMask authorization 4100:
Correct eth_accounts and chain ID did not guarantee
transaction signing. Removing onlyOwner did not help.
Removing the site's permissions in MetaMask and
reconnecting resolved the error.

Restore onlyOwner in playground source.
Do not copy unrestricted mint into Trashure.

Successful transaction evidence:
https://hashscan.io/testnet/transaction/0.0.7314364@1796270017.923618594

Contract ID 0.0.11708789.
Fee 0.08692008 HBAR.
Evidence supplied by user; not independently rechecked.

Still validate native payable HBAR behavior and mobile
wallet integration. Desktop success is not mobile proof.
