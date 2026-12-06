import { loadFixture, mine, time } from "@nomicfoundation/hardhat-network-helpers";
import { expect } from "chai";
import { ethers, network } from "hardhat";

const nativeUnitsPerTinybar = 10n ** 10n;
const salt = ethers.id("buyer-project");
const termsHash = ethers.id("one tabletop for local pickup");
const orderSalt = ethers.id("accepted tabletop offer");
const offerHash = ethers.id("agreed tabletop price and collection terms");

function requestTerms(label: string, maxAmount: bigint, expiry: number) {
  return [ethers.id(label), maxAmount, expiry, termsHash] as const;
}

function orderTerms(seller: string, amount: bigint, expiry: number) {
  return [orderSalt, seller, amount, expiry, offerHash] as const;
}

describe("TrashureProtocol", function () {
  async function deployVault() {
    const [owner, executor, other] = await ethers.getSigners();
    const vault = await ethers.deployContract("TrashureProtocol");
    const projectId = await vault.createProject.staticCall(salt);
    await vault.createProject(salt);

    return { vault, owner, executor, other, projectId };
  }

  async function deployAuthorizedVault() {
    const fixture = await deployVault();
    const { vault, executor, projectId } = fixture;
    await vault.deposit(projectId, { value: 100n * nativeUnitsPerTinybar });
    const expiry = (await time.latest()) + 3_600;
    await vault.authorizeAgent(projectId, executor.address, 60n, 40n, expiry);

    return { ...fixture, expiry };
  }

  async function deployWithFundedRequest() {
    const fixture = await deployAuthorizedVault();
    const { vault, executor, projectId, expiry } = fixture;
    const requestDeadline = expiry + 1_800;
    const request = [projectId, ...requestTerms("tabletop", 40n, requestDeadline)] as const;
    const agent = vault.connect(executor);
    const requestId = await agent.createRequest.staticCall(...request);
    await agent.createRequest(...request);
    return { ...fixture, requestId, requestDeadline, collectionDeadline: requestDeadline + 1_800 };
  }

  it("creates, funds, and authorizes a buyer-owned project in one transaction", async function () {
    const [buyer, executor, seller] = await ethers.getSigners();
    const vault = await ethers.deployContract("TrashureProtocol");
    const expiry = (await time.latest()) + 3_600;
    const value = 10n * nativeUnitsPerTinybar;
    const project = await vault.openFundedProject.staticCall(salt, executor.address, 6n, expiry, { value });
    await expect(vault.openFundedProject(salt, executor.address, 6n, expiry, { value }))
      .to.emit(vault, "ProjectCreated")
      .withArgs(project, buyer.address)
      .and.to.emit(vault, "Deposited")
      .withArgs(project, 10n)
      .and.to.emit(vault, "AgentAuthorized")
      .withArgs(project, executor.address, 10n, 6n, expiry);
    await expect(vault.openFundedProject(salt, executor.address, 6n, expiry, { value })).to.be.revertedWithCustomError(
      vault,
      "ProjectAlreadyExists",
    );
    const agent = vault.connect(executor);
    const request = [project, ...requestTerms("atomic", 6n, expiry)] as const;
    await expect(agent.createRequest(project, ...requestTerms("too much", 7n, expiry))).to.be.revertedWithCustomError(
      vault,
      "PerCommitCapExceeded",
    );
    const requestId = await agent.createRequest.staticCall(...request);
    await agent.createRequest(...request);
    const order = [requestId, ...orderTerms(seller.address, 5n, expiry)] as const;
    const orderId = await agent.convertRequestToOrder.staticCall(...order);
    await agent.convertRequestToOrder(...order);
    await vault.confirmCollection(orderId);
    expect(await vault.claimablePayments(seller.address)).to.equal(5n);
    await vault.connect(seller).claimPayment();
    await vault.withdrawAvailable(project, 5n);
    expect(await ethers.provider.getBalance(await vault.getAddress())).to.equal(0n);
  });

  it("rolls back the project and payment when one-step authorization fails", async function () {
    const [buyer, executor] = await ethers.getSigners();
    const vault = await ethers.deployContract("TrashureProtocol");
    const expiry = (await time.latest()) + 3_600;
    const value = nativeUnitsPerTinybar;
    const project = ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(["address", "bytes32"], [buyer.address, salt]),
    );
    await expect(vault.openFundedProject(salt, executor.address, 2n, expiry, { value })).to.be.revertedWithCustomError(
      vault,
      "InvalidAuthorization",
    );
    expect((await vault.projects(project)).owner).to.equal(ethers.ZeroAddress);
    expect(await ethers.provider.getBalance(await vault.getAddress())).to.equal(0n);
  });

  it("isolates project IDs and vault balances by owner", async function () {
    const { vault, owner, other, projectId } = await loadFixture(deployVault);
    const otherProjectId = await vault.connect(other).createProject.staticCall(salt);

    expect(otherProjectId).not.to.equal(projectId);
    await expect(vault.connect(other).createProject(salt))
      .to.emit(vault, "ProjectCreated")
      .withArgs(otherProjectId, other.address);
    await expect(vault.createProject(salt)).to.be.revertedWithCustomError(vault, "ProjectAlreadyExists");
    await expect(vault.deposit(ethers.ZeroHash, { value: nativeUnitsPerTinybar })).to.be.revertedWithCustomError(
      vault,
      "UnknownProject",
    );
    await expect(vault.deposit(projectId, { value: 4n * nativeUnitsPerTinybar }))
      .to.emit(vault, "Deposited")
      .withArgs(projectId, 4n);
    await vault.connect(other).deposit(otherProjectId, { value: 7n * nativeUnitsPerTinybar });

    await expect(vault.withdrawAvailable(projectId, 5n)).to.be.revertedWithCustomError(vault, "InsufficientAvailable");
    const withdrawal = await vault.withdrawAvailable(projectId, 3n);
    await expect(withdrawal).to.emit(vault, "Withdrawn").withArgs(projectId, 3n);
    await expect(withdrawal).to.changeEtherBalances(
      [owner, vault],
      [3n * nativeUnitsPerTinybar, -3n * nativeUnitsPerTinybar],
    );
    expect((await vault.projects(projectId)).available).to.equal(1n);
    expect((await vault.projects(otherProjectId)).available).to.equal(7n);
  });

  it("rejects zero amounts, sub-tinybar deposits and non-owner vault operations", async function () {
    const { vault, executor, projectId } = await loadFixture(deployVault);
    const expiry = (await time.latest()) + 3_600;

    await expect(vault.deposit(projectId)).to.be.revertedWithCustomError(vault, "InvalidAmount");
    await expect(vault.deposit(projectId, { value: nativeUnitsPerTinybar + 1n })).to.be.revertedWithCustomError(
      vault,
      "InvalidAmount",
    );
    await expect(vault.withdrawAvailable(projectId, 0n)).to.be.revertedWithCustomError(vault, "InvalidAmount");
    await vault.authorizeAgent(projectId, executor.address, 10n, 5n, expiry);
    await expect(
      vault.connect(executor).deposit(projectId, { value: nativeUnitsPerTinybar }),
    ).to.be.revertedWithCustomError(vault, "NotProjectOwner");
    await expect(vault.connect(executor).withdrawAvailable(projectId, 1n)).to.be.revertedWithCustomError(
      vault,
      "NotProjectOwner",
    );
    await expect(
      vault.connect(executor).authorizeAgent(projectId, executor.address, 10n, 5n, expiry),
    ).to.be.revertedWithCustomError(vault, "NotProjectOwner");
    await expect(vault.connect(executor).revokeAgent(projectId)).to.be.revertedWithCustomError(
      vault,
      "NotProjectOwner",
    );
  });

  it("requires a separate nonzero executor, ordered positive caps and a future expiry", async function () {
    const { vault, owner, executor, projectId } = await loadFixture(deployVault);
    const now = await time.latest();
    const expiry = now + 3_600;
    const invalid = [
      [ethers.ZeroAddress, 10n, 5n, expiry],
      [owner.address, 10n, 5n, expiry],
      [executor.address, 10n, 0n, expiry],
      [executor.address, 4n, 5n, expiry],
      [executor.address, 10n, 5n, now],
    ] as const;
    for (const [address, totalCap, perCommitCap, expires] of invalid) {
      await expect(
        vault.authorizeAgent(projectId, address, totalCap, perCommitCap, expires),
      ).to.be.revertedWithCustomError(vault, "InvalidAuthorization");
    }
  });

  it("enforces the per-commitment cap, cumulative cap and unreserved balance", async function () {
    const { vault, executor, projectId, expiry } = await loadFixture(deployAuthorizedVault);
    const agent = vault.connect(executor);
    await expect(agent.createRequest(projectId, ...requestTerms("empty", 0n, expiry))).to.be.revertedWithCustomError(
      vault,
      "InvalidAmount",
    );
    await expect(agent.createRequest(projectId, ...requestTerms("first", 41n, expiry))).to.be.revertedWithCustomError(
      vault,
      "PerCommitCapExceeded",
    );
    await agent.createRequest(projectId, ...requestTerms("first", 40n, expiry));
    await expect(agent.createRequest(projectId, ...requestTerms("second", 21n, expiry))).to.be.revertedWithCustomError(
      vault,
      "TotalCapExceeded",
    );
    await agent.createRequest(projectId, ...requestTerms("second", 19n, expiry));
    expect((await vault.projects(projectId)).reserved).to.equal(59n);

    await vault.deposit(projectId, { value: nativeUnitsPerTinybar });
    expect((await vault.authorizations(projectId)).totalCap).to.equal(60n);
    await vault.withdrawAvailable(projectId, 42n);
    const third = requestTerms("third", 1n, expiry);
    await expect(agent.createRequest(projectId, ...third)).to.be.revertedWithCustomError(
      vault,
      "InsufficientAvailable",
    );
    await vault.deposit(projectId, { value: nativeUnitsPerTinybar });
    await agent.createRequest(projectId, ...third);
    expect((await vault.projects(projectId)).reserved).to.equal(60n);
    expect((await vault.projects(projectId)).available).to.equal(0n);
  });

  it("rejects the same caller at the exact expiry boundary", async function () {
    const { vault, executor, other, projectId, expiry } = await loadFixture(deployAuthorizedVault);
    const first = requestTerms("first", 10n, expiry + 3_600);
    await expect(vault.connect(other).createRequest(projectId, ...first)).to.be.revertedWithCustomError(
      vault,
      "UnauthorizedExecutor",
    );
    await time.setNextBlockTimestamp(expiry - 1);
    await vault.connect(executor).createRequest(projectId, ...first);
    await time.setNextBlockTimestamp(expiry);
    await expect(
      vault.connect(executor).createRequest(projectId, ...requestTerms("second", 10n, expiry + 3_600)),
    ).to.be.revertedWithCustomError(vault, "AuthorizationExpired");
    expect((await vault.projects(projectId)).reserved).to.equal(10n);
  });

  it("retains live commitments when authority is revoked and replaced", async function () {
    const { vault, executor, other, projectId, expiry } = await loadFixture(deployAuthorizedVault);
    await vault.connect(executor).createRequest(projectId, ...requestTerms("first", 35n, expiry));
    const second = requestTerms("second", 10n, expiry);
    await expect(vault.revokeAgent(projectId)).to.emit(vault, "AgentRevoked").withArgs(projectId);
    await expect(vault.connect(executor).createRequest(projectId, ...second)).to.be.revertedWithCustomError(
      vault,
      "UnauthorizedExecutor",
    );
    await expect(vault.authorizeAgent(projectId, other.address, 34n, 20n, expiry)).to.be.revertedWithCustomError(
      vault,
      "TotalCapExceeded",
    );

    await expect(vault.authorizeAgent(projectId, other.address, 45n, 20n, expiry))
      .to.emit(vault, "AgentAuthorized")
      .withArgs(projectId, other.address, 45n, 20n, expiry);
    await expect(vault.connect(executor).createRequest(projectId, ...second)).to.be.revertedWithCustomError(
      vault,
      "UnauthorizedExecutor",
    );
    await expect(
      vault.connect(other).createRequest(projectId, ...requestTerms("second", 11n, expiry)),
    ).to.be.revertedWithCustomError(vault, "TotalCapExceeded");
    await vault.connect(other).createRequest(projectId, ...second);

    await expect(vault.withdrawAvailable(projectId, 56n)).to.be.revertedWithCustomError(vault, "InsufficientAvailable");
    await vault.withdrawAvailable(projectId, 55n);
    expect(await ethers.provider.getBalance(vault)).to.equal(45n * nativeUnitsPerTinybar);
  });

  it("accepts only one of two concurrently submitted reservations that exceed the total cap together", async function () {
    const { vault, executor, projectId, expiry } = await loadFixture(deployAuthorizedVault);
    const agent = vault.connect(executor);
    const nonce = await executor.getNonce();
    const gasLimit = 250_000n;
    await network.provider.send("evm_setAutomine", [false]);
    try {
      const first = await agent.createRequest(projectId, ...requestTerms("first", 40n, expiry), { nonce, gasLimit });
      const second = await agent.createRequest(projectId, ...requestTerms("second", 40n, expiry), {
        nonce: nonce + 1,
        gasLimit,
      });
      await mine();

      const accepted = await ethers.provider.getTransactionReceipt(first.hash);
      const rejected = await ethers.provider.getTransactionReceipt(second.hash);
      expect(accepted?.status).to.equal(1);
      expect(rejected?.status).to.equal(0);
      expect(accepted?.blockNumber).to.equal(rejected?.blockNumber);
      expect((await vault.projects(projectId)).reserved).to.equal(40n);
      expect((await vault.projects(projectId)).available).to.equal(60n);
    } finally {
      await network.provider.send("evm_setAutomine", [true]);
    }
  });

  it("records the request terms and prevents duplicate creation within a project", async function () {
    const { vault, owner, executor, other, projectId, expiry } = await loadFixture(deployAuthorizedVault);
    const terms = requestTerms("tabletop", 40n, expiry);
    const agent = vault.connect(executor);
    const requestId = await agent.createRequest.staticCall(projectId, ...terms);
    await expect(agent.createRequest(projectId, ...terms))
      .to.emit(vault, "RequestCreated")
      .withArgs(projectId, requestId, 40n, expiry, termsHash);
    const request = await vault.fundedRequests(requestId);
    expect(request.projectId).to.equal(projectId);
    expect(request.maxAmount).to.equal(40n);
    expect(request.expiry).to.equal(expiry);
    expect(request.termsHash).to.equal(termsHash);
    expect(request.status).to.equal(1n);
    await expect(agent.createRequest(projectId, ...terms)).to.be.revertedWithCustomError(vault, "RequestAlreadyExists");
    expect((await vault.projects(projectId)).available).to.equal(60n);
    expect((await vault.projects(projectId)).reserved).to.equal(40n);

    const secondProjectId = await vault.connect(other).createProject.staticCall(salt);
    await vault.connect(other).createProject(salt);
    await vault.connect(other).deposit(secondProjectId, { value: 40n * nativeUnitsPerTinybar });
    await vault.connect(other).authorizeAgent(secondProjectId, owner.address, 40n, 40n, expiry);
    await expect(agent.createRequest(secondProjectId, ...terms)).to.be.revertedWithCustomError(
      vault,
      "UnauthorizedExecutor",
    );
    const secondRequestId = await vault.createRequest.staticCall(secondProjectId, ...terms);
    expect(secondRequestId).not.to.equal(requestId);
    await vault.createRequest(secondProjectId, ...terms);
    expect((await vault.projects(secondProjectId)).reserved).to.equal(40n);
    expect((await vault.projects(projectId)).reserved).to.equal(40n);
  });

  it("requires a future request deadline and a terms hash before reserving any funds", async function () {
    const { vault, executor, projectId, expiry } = await loadFixture(deployAuthorizedVault);
    const agent = vault.connect(executor);
    const requestSalt = ethers.id("tabletop");
    const requestDeadline = (await time.latest()) + 1;
    await time.setNextBlockTimestamp(requestDeadline);
    await expect(
      agent.createRequest(projectId, requestSalt, 40n, requestDeadline, termsHash),
    ).to.be.revertedWithCustomError(vault, "RequestDeadlinePassed");
    await expect(
      agent.createRequest(projectId, requestSalt, 40n, expiry, ethers.ZeroHash),
    ).to.be.revertedWithCustomError(vault, "InvalidTermsHash");
    expect((await vault.projects(projectId)).available).to.equal(100n);
    expect((await vault.projects(projectId)).reserved).to.equal(0n);
  });

  it("lets the owner cancel after revocation and releases the reserve exactly once", async function () {
    const { vault, executor, other, projectId, expiry } = await loadFixture(deployAuthorizedVault);
    const terms = requestTerms("tabletop", 40n, expiry);
    const agent = vault.connect(executor);
    const requestId = await agent.createRequest.staticCall(projectId, ...terms);
    await agent.createRequest(projectId, ...terms);
    await expect(vault.connect(other).cancelRequest(requestId)).to.be.revertedWithCustomError(
      vault,
      "UnauthorizedExecutor",
    );
    await vault.revokeAgent(projectId);
    await expect(agent.cancelRequest(requestId)).to.be.revertedWithCustomError(vault, "UnauthorizedExecutor");
    expect((await vault.projects(projectId)).reserved).to.equal(40n);

    await expect(vault.cancelRequest(requestId)).to.emit(vault, "RequestCancelled").withArgs(projectId, requestId);
    await expect(vault.cancelRequest(requestId)).to.be.revertedWithCustomError(vault, "RequestNotActive");
    await expect(vault.expireRequest(requestId)).to.be.revertedWithCustomError(vault, "RequestNotActive");
    await vault.authorizeAgent(projectId, executor.address, 60n, 40n, expiry);
    await expect(agent.createRequest(projectId, ...terms)).to.be.revertedWithCustomError(vault, "RequestAlreadyExists");
    expect((await vault.fundedRequests(requestId)).status).to.equal(2n);
    expect((await vault.projects(projectId)).available).to.equal(100n);
    expect((await vault.projects(projectId)).reserved).to.equal(0n);
  });

  it("lets the current executor cancel and restores room under the cumulative cap", async function () {
    const { vault, executor, other, projectId, expiry } = await loadFixture(deployAuthorizedVault);
    const agent = vault.connect(executor);
    const first = requestTerms("tabletop", 40n, expiry + 3_600);
    const requestId = await agent.createRequest.staticCall(projectId, ...first);
    await agent.createRequest(projectId, ...first);
    await agent.createRequest(projectId, ...requestTerms("supports", 20n, expiry + 3_600));
    await vault.authorizeAgent(projectId, other.address, 60n, 40n, expiry);
    await expect(agent.cancelRequest(requestId)).to.be.revertedWithCustomError(vault, "UnauthorizedExecutor");

    const replacement = vault.connect(other);
    const next = requestTerms("alternate tabletop", 40n, expiry + 3_600);
    await expect(replacement.createRequest(projectId, ...next)).to.be.revertedWithCustomError(
      vault,
      "TotalCapExceeded",
    );
    await expect(replacement.cancelRequest(requestId))
      .to.emit(vault, "RequestCancelled")
      .withArgs(projectId, requestId);
    const nextId = await replacement.createRequest.staticCall(projectId, ...next);
    await replacement.createRequest(projectId, ...next);
    expect((await vault.projects(projectId)).reserved).to.equal(60n);

    await time.setNextBlockTimestamp(expiry);
    await expect(replacement.cancelRequest(nextId)).to.be.revertedWithCustomError(vault, "AuthorizationExpired");
    await vault.cancelRequest(nextId);
    expect((await vault.projects(projectId)).reserved).to.equal(20n);
  });

  it("makes expiry permissionless at the exact deadline and preserves other requests", async function () {
    const { vault, executor, other, projectId, expiry } = await loadFixture(deployAuthorizedVault);
    const agent = vault.connect(executor);
    const deadline = expiry + 3_600;
    const first = requestTerms("tabletop", 40n, deadline);
    const second = requestTerms("supports", 20n, deadline);
    const requestId = await agent.createRequest.staticCall(projectId, ...first);
    const secondId = await agent.createRequest.staticCall(projectId, ...second);
    await agent.createRequest(projectId, ...first);
    await agent.createRequest(projectId, ...second);
    await vault.revokeAgent(projectId);

    await time.setNextBlockTimestamp(deadline - 1);
    await expect(vault.connect(other).expireRequest(requestId)).to.be.revertedWithCustomError(
      vault,
      "RequestDeadlineNotReached",
    );
    await time.setNextBlockTimestamp(deadline);
    const expiration = await vault.connect(other).expireRequest(requestId);
    const receipt = await expiration.wait();
    const block = await ethers.provider.getBlock(receipt!.blockNumber);
    expect(block?.timestamp).to.equal(deadline);
    await expect(expiration).to.emit(vault, "RequestExpired").withArgs(projectId, requestId);
    await expect(vault.expireRequest(requestId)).to.be.revertedWithCustomError(vault, "RequestNotActive");
    await expect(vault.cancelRequest(secondId)).to.be.revertedWithCustomError(vault, "RequestDeadlinePassed");
    expect((await vault.fundedRequests(requestId)).status).to.equal(3n);
    expect((await vault.fundedRequests(secondId)).status).to.equal(1n);
    expect((await vault.projects(projectId)).available).to.equal(80n);
    expect((await vault.projects(projectId)).reserved).to.equal(20n);
    expect(await ethers.provider.getBalance(vault)).to.equal(100n * nativeUnitsPerTinybar);
  });

  it("rolls back failed payments and blocks nested withdrawals", async function () {
    const { vault } = await loadFixture(deployVault);
    const receiver = await ethers.deployContract("VaultWithdrawalReceiver", [vault]);
    const projectId = await receiver.projectId();
    await receiver.deposit({ value: 10n * nativeUnitsPerTinybar });

    await expect(receiver.withdraw(4n, true)).to.be.revertedWithCustomError(vault, "WithdrawalFailed");
    expect((await vault.projects(projectId)).available).to.equal(10n);
    expect(await ethers.provider.getBalance(vault)).to.equal(10n * nativeUnitsPerTinybar);

    await receiver.withdraw(4n, false);
    expect(await receiver.nestedWithdrawalError()).to.equal(ethers.id("ReentrancyGuardReentrantCall()").slice(0, 10));
    expect((await vault.projects(projectId)).available).to.equal(6n);
    expect(await ethers.provider.getBalance(receiver)).to.equal(4n * nativeUnitsPerTinybar);
  });

  describe("escrow conversion", function () {
    it("escrows only the agreed price and releases the remainder for other commitments", async function () {
      const { vault, executor, other, projectId, requestId, requestDeadline, collectionDeadline } =
        await loadFixture(deployWithFundedRequest);
      const agent = vault.connect(executor);
      await agent.createRequest(projectId, ...requestTerms("supports", 20n, requestDeadline));
      const args = [requestId, ...orderTerms(other.address, 25n, collectionDeadline)] as const;
      const orderId = await agent.convertRequestToOrder.staticCall(...args);
      const conversion = await agent.convertRequestToOrder(...args);
      await expect(conversion).to.emit(vault, "RequestConverted").withArgs(projectId, requestId, orderId, 25n, 15n);
      await expect(conversion).to.changeEtherBalances([vault, other], [0n, 0n]);

      const request = await vault.fundedRequests(requestId);
      expect(request.status).to.equal(4n);
      expect(request.orderId).to.equal(orderId);
      const order = await vault.escrowOrders(orderId);
      expect(order.projectId).to.equal(projectId);
      expect(order.requestId).to.equal(requestId);
      expect(order.seller).to.equal(other.address);
      expect(order.amount).to.equal(25n);
      expect(order.expiry).to.equal(collectionDeadline);
      expect(order.termsHash).to.equal(offerHash);
      expect(order.status).to.equal(1n);

      const project = await vault.projects(projectId);
      expect(project.available).to.equal(55n);
      expect(project.reserved).to.equal(20n);
      expect(project.escrowed).to.equal(25n);
      await agent.createRequest(projectId, ...requestTerms("hardware", 15n, requestDeadline));
      await expect(
        agent.createRequest(projectId, ...requestTerms("finish", 1n, requestDeadline)),
      ).to.be.revertedWithCustomError(vault, "TotalCapExceeded");
    });

    it("converts at the full cap without double-counting the reserve and protects escrow after revocation", async function () {
      const { vault, executor, other, projectId, requestId, expiry, requestDeadline, collectionDeadline } =
        await loadFixture(deployWithFundedRequest);
      const agent = vault.connect(executor);
      await agent.createRequest(projectId, ...requestTerms("supports", 20n, requestDeadline));
      const args = [requestId, ...orderTerms(other.address, 40n, collectionDeadline)] as const;
      const orderId = await agent.convertRequestToOrder.staticCall(...args);
      await expect(agent.convertRequestToOrder(...args))
        .to.emit(vault, "RequestConverted")
        .withArgs(projectId, requestId, orderId, 40n, 0n);
      await vault.revokeAgent(projectId);
      await expect(vault.authorizeAgent(projectId, executor.address, 59n, 40n, expiry)).to.be.revertedWithCustomError(
        vault,
        "TotalCapExceeded",
      );
      await expect(vault.withdrawAvailable(projectId, 41n)).to.be.revertedWithCustomError(
        vault,
        "InsufficientAvailable",
      );
      await vault.withdrawAvailable(projectId, 40n);
      expect((await vault.escrowOrders(orderId)).status).to.equal(1n);
      expect((await vault.projects(projectId)).escrowed).to.equal(40n);
      expect(await ethers.provider.getBalance(vault)).to.equal(60n * nativeUnitsPerTinybar);
    });

    it("rejects invalid prices, seller, collection deadline and terms without changing the reserve", async function () {
      const { vault, executor, other, projectId, requestId, collectionDeadline } =
        await loadFixture(deployWithFundedRequest);
      const agent = vault.connect(executor);
      const vaultAddress = await vault.getAddress();
      const invalid = [
        [orderTerms(other.address, 0n, collectionDeadline), "InvalidAmount"],
        [orderTerms(other.address, 41n, collectionDeadline), "RequestAmountExceeded"],
        [orderTerms(ethers.ZeroAddress, 25n, collectionDeadline), "InvalidSeller"],
        [orderTerms(vaultAddress, 25n, collectionDeadline), "InvalidSeller"],
        [orderTerms(other.address, 25n, await time.latest()), "OrderDeadlinePassed"],
        [[orderSalt, other.address, 25n, collectionDeadline, ethers.ZeroHash], "InvalidTermsHash"],
      ] as const;
      for (const [terms, error] of invalid) {
        await expect(agent.convertRequestToOrder(requestId, ...terms)).to.be.revertedWithCustomError(vault, error);
      }
      expect((await vault.fundedRequests(requestId)).status).to.equal(1n);
      expect((await vault.projects(projectId)).reserved).to.equal(40n);
      expect((await vault.projects(projectId)).escrowed).to.equal(0n);
    });

    it("rechecks the current executor and per-commitment cap before converting", async function () {
      const { vault, executor, other, owner, projectId, requestId, expiry, collectionDeadline } =
        await loadFixture(deployWithFundedRequest);
      const args = [requestId, ...orderTerms(owner.address, 25n, collectionDeadline)] as const;
      await expect(vault.convertRequestToOrder(...args)).to.be.revertedWithCustomError(vault, "UnauthorizedExecutor");
      await vault.revokeAgent(projectId);
      await expect(vault.connect(executor).convertRequestToOrder(...args)).to.be.revertedWithCustomError(
        vault,
        "UnauthorizedExecutor",
      );
      await vault.authorizeAgent(projectId, other.address, 60n, 25n, expiry);
      await expect(vault.connect(executor).convertRequestToOrder(...args)).to.be.revertedWithCustomError(
        vault,
        "UnauthorizedExecutor",
      );
      await expect(
        vault.connect(other).convertRequestToOrder(requestId, ...orderTerms(owner.address, 26n, collectionDeadline)),
      ).to.be.revertedWithCustomError(vault, "PerCommitCapExceeded");
      await vault.connect(other).convertRequestToOrder(...args);
      expect((await vault.projects(projectId)).escrowed).to.equal(25n);
    });

    it("rejects conversion at either the authority or request deadline", async function () {
      const { vault, executor, other, projectId, requestId, expiry, requestDeadline, collectionDeadline } =
        await loadFixture(deployWithFundedRequest);
      const agent = vault.connect(executor);
      const args = [requestId, ...orderTerms(other.address, 25n, collectionDeadline)] as const;
      await time.setNextBlockTimestamp(expiry);
      await expect(agent.convertRequestToOrder(...args)).to.be.revertedWithCustomError(vault, "AuthorizationExpired");
      await vault.authorizeAgent(projectId, executor.address, 60n, 40n, collectionDeadline);
      await time.setNextBlockTimestamp(requestDeadline);
      await expect(agent.convertRequestToOrder(...args)).to.be.revertedWithCustomError(vault, "RequestDeadlinePassed");
      await vault.expireRequest(requestId);
      await expect(agent.convertRequestToOrder(...args)).to.be.revertedWithCustomError(vault, "RequestNotActive");
      expect((await vault.projects(projectId)).available).to.equal(100n);
    });

    it("rejects two conversions of one request and reuse of the order ID for a different request", async function () {
      const { vault, executor, other, projectId, requestId, requestDeadline, collectionDeadline } =
        await loadFixture(deployWithFundedRequest);
      const agent = vault.connect(executor);
      const terms = orderTerms(other.address, 20n, collectionDeadline);
      await agent.convertRequestToOrder(requestId, ...terms);
      await expect(
        agent.convertRequestToOrder(
          requestId,
          ethers.id("second order"),
          other.address,
          20n,
          collectionDeadline,
          offerHash,
        ),
      ).to.be.revertedWithCustomError(vault, "RequestNotActive");
      await expect(vault.cancelRequest(requestId)).to.be.revertedWithCustomError(vault, "RequestNotActive");
      await expect(vault.expireRequest(requestId)).to.be.revertedWithCustomError(vault, "RequestNotActive");

      const next = [projectId, ...requestTerms("supports", 20n, requestDeadline)] as const;
      const secondRequestId = await agent.createRequest.staticCall(...next);
      await agent.createRequest(...next);
      await expect(agent.convertRequestToOrder(secondRequestId, ...terms)).to.be.revertedWithCustomError(
        vault,
        "OrderAlreadyExists",
      );
      expect((await vault.fundedRequests(secondRequestId)).status).to.equal(1n);
      expect((await vault.projects(projectId)).reserved).to.equal(20n);
      expect((await vault.projects(projectId)).escrowed).to.equal(20n);
    });
  });

  describe("collection, refunds and seller payments", function () {
    async function deployWithEscrowedOrder() {
      const fixture = await deployWithFundedRequest();
      const { vault, executor, other, requestId, expiry } = fixture;
      const orderDeadline = expiry - 600;
      const args = [requestId, ...orderTerms(other.address, 25n, orderDeadline)] as const;
      const agent = vault.connect(executor);
      const orderId = await agent.convertRequestToOrder.staticCall(...args);
      await agent.convertRequestToOrder(...args);
      return { ...fixture, seller: other, orderId, orderDeadline };
    }

    it("lets only the buyer confirm and only the seller claim once, even after revocation", async function () {
      const { vault, executor, seller, projectId, orderId, orderDeadline } = await loadFixture(deployWithEscrowedOrder);
      await expect(vault.connect(executor).confirmCollection(orderId)).to.be.revertedWithCustomError(
        vault,
        "NotProjectOwner",
      );
      await expect(vault.connect(seller).confirmCollection(orderId)).to.be.revertedWithCustomError(
        vault,
        "NotProjectOwner",
      );
      await expect(vault.connect(seller).claimPayment()).to.be.revertedWithCustomError(vault, "NoPaymentToClaim");
      await vault.revokeAgent(projectId);

      await time.setNextBlockTimestamp(orderDeadline - 1);
      const confirmation = await vault.confirmCollection(orderId);
      await expect(confirmation)
        .to.emit(vault, "CollectionConfirmed")
        .withArgs(projectId, orderId, seller.address, 25n);
      await expect(confirmation).to.changeEtherBalances([vault, seller], [0n, 0n]);
      expect((await vault.escrowOrders(orderId)).status).to.equal(2n);
      expect((await vault.projects(projectId)).escrowed).to.equal(0n);
      expect((await vault.projects(projectId)).settled).to.equal(25n);
      expect(await vault.claimablePayments(seller.address)).to.equal(25n);

      await expect(vault.confirmCollection(orderId)).to.be.revertedWithCustomError(vault, "OrderNotEscrowed");
      await expect(vault.refundExpiredOrder(orderId)).to.be.revertedWithCustomError(vault, "OrderNotEscrowed");
      await expect(vault.claimPayment()).to.be.revertedWithCustomError(vault, "NoPaymentToClaim");
      await expect(vault.withdrawAvailable(projectId, 76n)).to.be.revertedWithCustomError(
        vault,
        "InsufficientAvailable",
      );
      await vault.withdrawAvailable(projectId, 75n);
      const claim = await vault.connect(seller).claimPayment();
      await expect(claim).to.emit(vault, "PaymentClaimed").withArgs(seller.address, 25n);
      await expect(claim).to.changeEtherBalances(
        [vault, seller],
        [-25n * nativeUnitsPerTinybar, 25n * nativeUnitsPerTinybar],
      );
      expect(await vault.claimablePayments(seller.address)).to.equal(0n);
      expect(await ethers.provider.getBalance(vault)).to.equal(0n);
      await expect(vault.connect(seller).claimPayment()).to.be.revertedWithCustomError(vault, "NoPaymentToClaim");
    });

    it("continues to count settled spending after payout and later authorization changes", async function () {
      const { vault, executor, seller, projectId, orderId, expiry, requestDeadline } =
        await loadFixture(deployWithEscrowedOrder);
      await vault.confirmCollection(orderId);
      await vault.connect(seller).claimPayment();
      await vault.revokeAgent(projectId);
      await expect(vault.authorizeAgent(projectId, executor.address, 24n, 24n, expiry)).to.be.revertedWithCustomError(
        vault,
        "TotalCapExceeded",
      );
      await vault.authorizeAgent(projectId, executor.address, 60n, 40n, expiry);

      const agent = vault.connect(executor);
      const next = [projectId, ...requestTerms("supports", 35n, requestDeadline)] as const;
      await expect(
        agent.createRequest(projectId, ...requestTerms("over budget", 36n, requestDeadline)),
      ).to.be.revertedWithCustomError(vault, "TotalCapExceeded");
      const nextId = await agent.createRequest.staticCall(...next);
      await agent.createRequest(...next);
      await agent.convertRequestToOrder(
        nextId,
        ethers.id("supports order"),
        seller.address,
        35n,
        requestDeadline,
        offerHash,
      );
      const project = await vault.projects(projectId);
      expect(project.settled).to.equal(25n);
      expect(project.escrowed).to.equal(35n);
      expect(project.reserved).to.equal(0n);
    });

    it("rejects collection at the exact order deadline", async function () {
      const { vault, seller, orderId, orderDeadline } = await loadFixture(deployWithEscrowedOrder);
      await time.increaseTo(orderDeadline);
      await expect(vault.confirmCollection.staticCall(orderId)).to.be.revertedWithCustomError(
        vault,
        "OrderDeadlinePassed",
      );
      expect(await vault.claimablePayments(seller.address)).to.equal(0n);
      expect((await vault.escrowOrders(orderId)).status).to.equal(1n);
    });

    it("lets a third party refund at the exact deadline and restores the buyer's spending capacity once", async function () {
      const { vault, executor, seller, projectId, orderId, orderDeadline, requestDeadline, expiry } =
        await loadFixture(deployWithEscrowedOrder);
      const agent = vault.connect(executor);
      const [, , , thirdParty] = await ethers.getSigners();
      await agent.createRequest(projectId, ...requestTerms("supports", 35n, requestDeadline));
      const replacement = requestTerms("replacement tabletop", 25n, requestDeadline);
      await expect(agent.createRequest(projectId, ...replacement)).to.be.revertedWithCustomError(
        vault,
        "TotalCapExceeded",
      );
      await vault.revokeAgent(projectId);
      await time.increaseTo(orderDeadline - 1);
      await expect(vault.connect(thirdParty).refundExpiredOrder.staticCall(orderId)).to.be.revertedWithCustomError(
        vault,
        "OrderDeadlineNotReached",
      );
      await time.setNextBlockTimestamp(orderDeadline);
      const refund = await vault.connect(thirdParty).refundExpiredOrder(orderId);
      await expect(refund).to.emit(vault, "OrderRefunded").withArgs(projectId, orderId, 25n);
      const receipt = await refund.wait();
      expect(await time.latestBlock()).to.equal(receipt?.blockNumber);
      expect(await time.latest()).to.equal(orderDeadline);
      expect((await vault.escrowOrders(orderId)).status).to.equal(3n);
      const project = await vault.projects(projectId);
      expect(project.available).to.equal(65n);
      expect(project.escrowed).to.equal(0n);
      expect(project.settled).to.equal(0n);
      expect(project.reserved).to.equal(35n);
      expect(await vault.claimablePayments(seller.address)).to.equal(0n);
      await expect(vault.refundExpiredOrder(orderId)).to.be.revertedWithCustomError(vault, "OrderNotEscrowed");
      await expect(vault.confirmCollection(orderId)).to.be.revertedWithCustomError(vault, "OrderNotEscrowed");
      await vault.authorizeAgent(projectId, executor.address, 60n, 40n, expiry);
      await agent.createRequest(projectId, ...replacement);
      expect((await vault.projects(projectId)).reserved).to.equal(60n);
    });

    it("aggregates a seller's confirmed orders and preserves another seller's balance", async function () {
      const { vault, executor, seller, projectId, orderId, requestDeadline } =
        await loadFixture(deployWithEscrowedOrder);
      const [, , , secondSeller] = await ethers.getSigners();
      const agent = vault.connect(executor);
      for (const [label, recipient, amount] of [
        ["supports", seller.address, 15n],
        ["hardware", secondSeller.address, 10n],
      ] as const) {
        const request = [projectId, ...requestTerms(label, amount, requestDeadline)] as const;
        const requestId = await agent.createRequest.staticCall(...request);
        await agent.createRequest(...request);
        const order = [requestId, ethers.id(`${label} order`), recipient, amount, requestDeadline, offerHash] as const;
        const nextOrderId = await agent.convertRequestToOrder.staticCall(...order);
        await agent.convertRequestToOrder(...order);
        await vault.confirmCollection(nextOrderId);
      }
      await vault.confirmCollection(orderId);
      expect(await vault.claimablePayments(seller.address)).to.equal(40n);
      expect(await vault.claimablePayments(secondSeller.address)).to.equal(10n);
      await expect(vault.connect(seller).claimPayment()).to.emit(vault, "PaymentClaimed").withArgs(seller.address, 40n);
      expect(await vault.claimablePayments(secondSeller.address)).to.equal(10n);
      await expect(vault.connect(secondSeller).claimPayment())
        .to.emit(vault, "PaymentClaimed")
        .withArgs(secondSeller.address, 10n);
      expect((await vault.projects(projectId)).settled).to.equal(50n);
      expect(await ethers.provider.getBalance(vault)).to.equal(50n * nativeUnitsPerTinybar);
    });

    it("keeps the seller credit after a failed payout and blocks a nested claim", async function () {
      const { vault, executor, projectId, requestId, collectionDeadline } = await loadFixture(deployWithFundedRequest);
      const receiver = await ethers.deployContract("SellerPaymentReceiver", [vault]);
      const seller = await receiver.getAddress();
      const agent = vault.connect(executor);
      const order = [requestId, ...orderTerms(seller, 25n, collectionDeadline)] as const;
      const orderId = await agent.convertRequestToOrder.staticCall(...order);
      await agent.convertRequestToOrder(...order);
      await vault.confirmCollection(orderId);

      await expect(receiver.claim(true)).to.be.revertedWithCustomError(vault, "WithdrawalFailed");
      expect(await vault.claimablePayments(seller)).to.equal(25n);
      expect((await vault.projects(projectId)).settled).to.equal(25n);
      expect(await ethers.provider.getBalance(vault)).to.equal(100n * nativeUnitsPerTinybar);
      await expect(receiver.claim(false)).to.emit(vault, "PaymentClaimed").withArgs(seller, 25n);
      expect(await receiver.nestedClaimError()).to.equal(ethers.id("ReentrancyGuardReentrantCall()").slice(0, 10));
      expect(await ethers.provider.getBalance(receiver)).to.equal(25n * nativeUnitsPerTinybar);
      expect(await vault.claimablePayments(seller)).to.equal(0n);
    });
  });
});
