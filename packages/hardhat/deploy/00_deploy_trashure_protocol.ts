import type { DeployFunction } from "hardhat-deploy/types";

import { getDeployGasPrice } from "../utils/getDeployGasPrice";

const deployTrashureProtocol: DeployFunction = async hre => {
  const { chainId } = await hre.ethers.provider.getNetwork();
  if (chainId !== 296n && chainId !== 31337n) throw new Error("Use Hedera Testnet or the local chain.");
  const { deployer } = await hre.getNamedAccounts();
  if (!deployer) throw new Error("Set a funded Testnet deployer before deploying.");
  const gasPrice = chainId === 296n ? await getDeployGasPrice(hre) : undefined;
  await hre.deployments.deploy("TrashureProtocol", { from: deployer, args: [], gasPrice, log: true });
};

deployTrashureProtocol.tags = ["TrashureProtocol"];
export default deployTrashureProtocol;
