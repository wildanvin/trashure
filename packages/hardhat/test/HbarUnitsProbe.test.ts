import { expect } from "chai";
import { ethers } from "hardhat";

describe("HbarUnitsProbe", function () {
  it("records and returns the full principal in local EVM units", async function () {
    const [owner] = await ethers.getSigners();
    const probe = await ethers.deployContract("HbarUnitsProbe");
    const address = await probe.getAddress();
    const value = ethers.parseEther("0.01234567");

    await expect(probe.deposit({ value })).to.emit(probe, "DepositObserved").withArgs(value, value);
    expect(await ethers.provider.getBalance(address)).to.equal(value);

    const withdrawal = await probe.withdraw();
    await expect(withdrawal).to.emit(probe, "WithdrawalObserved").withArgs(value, 0n);
    await expect(withdrawal).to.changeEtherBalances([owner, address], [value, -value]);
    await expect(probe.withdraw()).to.be.revertedWithCustomError(probe, "NoFunds");
  });

  it("rejects empty deposits and calls from other accounts", async function () {
    const [, other] = await ethers.getSigners();
    const probe = await ethers.deployContract("HbarUnitsProbe");

    await expect(probe.deposit()).to.be.revertedWithCustomError(probe, "NoFunds");
    await expect(probe.connect(other).deposit({ value: 1n })).to.be.revertedWithCustomError(probe, "NotOwner");
    await expect(probe.connect(other).withdraw()).to.be.revertedWithCustomError(probe, "NotOwner");
  });
});
