// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import { ReentrancyGuard } from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice Per-project HBAR vault, funded requests and order escrow. Amounts are in tinybar.
contract TrashureProtocol is ReentrancyGuard {
    error UnsupportedChain(uint256 chainId);
    error ProjectAlreadyExists();
    error UnknownProject();
    error NotProjectOwner();
    error InvalidAmount();
    error InsufficientAvailable();
    error InvalidAuthorization();
    error UnauthorizedExecutor();
    error AuthorizationExpired();
    error PerCommitCapExceeded();
    error TotalCapExceeded();
    error RequestAlreadyExists();
    error RequestNotActive();
    error InvalidTermsHash();
    error RequestDeadlinePassed();
    error RequestDeadlineNotReached();
    error RequestAmountExceeded();
    error OrderAlreadyExists();
    error OrderNotEscrowed();
    error OrderDeadlinePassed();
    error OrderDeadlineNotReached();
    error InvalidSeller();
    error NoPaymentToClaim();
    error WithdrawalFailed();

    event ProjectCreated(bytes32 indexed projectId, address indexed owner);
    event Deposited(bytes32 indexed projectId, uint256 amount);
    event AgentAuthorized(
        bytes32 indexed projectId,
        address indexed executor,
        uint256 totalCap,
        uint256 perCommitCap,
        uint256 expiry
    );
    event AgentRevoked(bytes32 indexed projectId);
    event Withdrawn(bytes32 indexed projectId, uint256 amount);
    event RequestCreated(
        bytes32 indexed projectId,
        bytes32 indexed requestId,
        uint256 maxAmount,
        uint256 expiry,
        bytes32 termsHash
    );
    event RequestCancelled(bytes32 indexed projectId, bytes32 indexed requestId);
    event RequestExpired(bytes32 indexed projectId, bytes32 indexed requestId);
    event RequestConverted(
        bytes32 indexed projectId,
        bytes32 indexed requestId,
        bytes32 indexed orderId,
        uint256 amount,
        uint256 releasedAmount
    );
    event CollectionConfirmed(
        bytes32 indexed projectId,
        bytes32 indexed orderId,
        address indexed seller,
        uint256 amount
    );
    event OrderRefunded(bytes32 indexed projectId, bytes32 indexed orderId, uint256 amount);
    event PaymentClaimed(address indexed seller, uint256 amount);

    struct Project {
        address owner;
        uint256 available;
        uint256 reserved;
        uint256 escrowed;
        uint256 settled;
    }

    struct AgentAuthorization {
        address executor;
        uint256 totalCap;
        uint256 perCommitCap;
        uint256 expiry;
    }

    enum RequestStatus {
        None,
        Active,
        Cancelled,
        Expired,
        Converted
    }

    struct FundedRequest {
        bytes32 projectId;
        uint256 maxAmount;
        uint256 expiry;
        bytes32 termsHash;
        RequestStatus status;
        bytes32 orderId;
    }

    enum OrderStatus {
        None,
        Escrowed,
        Settled,
        Refunded
    }

    struct EscrowOrder {
        bytes32 projectId;
        bytes32 requestId;
        address seller;
        uint256 amount;
        uint256 expiry;
        bytes32 termsHash;
        OrderStatus status;
    }

    mapping(bytes32 => Project) public projects;
    mapping(bytes32 => AgentAuthorization) public authorizations;
    mapping(bytes32 => FundedRequest) public fundedRequests;
    mapping(bytes32 => EscrowOrder) public escrowOrders;
    mapping(address => uint256) public claimablePayments;

    uint256 private immutable nativeUnitsPerTinybar;

    constructor() {
        if (block.chainid == 296) {
            nativeUnitsPerTinybar = 1;
        } else if (block.chainid == 31337) {
            nativeUnitsPerTinybar = 10 ** 10;
        } else {
            revert UnsupportedChain(block.chainid);
        }
    }

    function createProject(bytes32 salt) external returns (bytes32 projectId) {
        return _createProject(salt);
    }

    /// @notice Sets up a new owner-controlled project and caps the executor at the amount paid.
    function openFundedProject(
        bytes32 salt,
        address executor,
        uint256 perCommitCap,
        uint256 expiry
    ) external payable returns (bytes32 projectId) {
        projectId = _createProject(salt);
        Project storage project = projects[projectId];
        uint256 amount = _deposit(projectId, project);
        _authorizeAgent(projectId, project, executor, amount, perCommitCap, expiry);
    }

    function _createProject(bytes32 salt) private returns (bytes32 projectId) {
        projectId = keccak256(abi.encode(msg.sender, salt));
        Project storage project = projects[projectId];
        if (project.owner != address(0)) revert ProjectAlreadyExists();

        project.owner = msg.sender;
        emit ProjectCreated(projectId, msg.sender);
    }

    function deposit(bytes32 projectId) external payable {
        _deposit(projectId, _ownedProject(projectId));
    }

    function _deposit(bytes32 projectId, Project storage project) private returns (uint256 amount) {
        if (msg.value == 0 || msg.value % nativeUnitsPerTinybar != 0) revert InvalidAmount();

        amount = msg.value / nativeUnitsPerTinybar;
        project.available += amount;
        emit Deposited(projectId, amount);
    }

    function authorizeAgent(
        bytes32 projectId,
        address executor,
        uint256 totalCap,
        uint256 perCommitCap,
        uint256 expiry
    ) external {
        _authorizeAgent(projectId, _ownedProject(projectId), executor, totalCap, perCommitCap, expiry);
    }

    function _authorizeAgent(
        bytes32 projectId,
        Project storage project,
        address executor,
        uint256 totalCap,
        uint256 perCommitCap,
        uint256 expiry
    ) private {
        if (
            executor == address(0) ||
            executor == project.owner ||
            perCommitCap == 0 ||
            totalCap < perCommitCap ||
            expiry <= block.timestamp
        ) {
            revert InvalidAuthorization();
        }
        if (totalCap < _consumedBudget(project)) revert TotalCapExceeded();

        authorizations[projectId] = AgentAuthorization(executor, totalCap, perCommitCap, expiry);
        emit AgentAuthorized(projectId, executor, totalCap, perCommitCap, expiry);
    }

    function revokeAgent(bytes32 projectId) external {
        _ownedProject(projectId);
        delete authorizations[projectId];
        emit AgentRevoked(projectId);
    }

    function createRequest(
        bytes32 projectId,
        bytes32 requestSalt,
        uint256 maxAmount,
        uint256 expiry,
        bytes32 termsHash
    ) external returns (bytes32 requestId) {
        requestId = keccak256(abi.encode(projectId, requestSalt));
        if (fundedRequests[requestId].status != RequestStatus.None) revert RequestAlreadyExists();
        if (block.timestamp >= expiry) revert RequestDeadlinePassed();
        if (termsHash == bytes32(0)) revert InvalidTermsHash();

        _reserveCommitment(projectId, maxAmount);
        fundedRequests[requestId] = FundedRequest(
            projectId,
            maxAmount,
            expiry,
            termsHash,
            RequestStatus.Active,
            bytes32(0)
        );
        emit RequestCreated(projectId, requestId, maxAmount, expiry, termsHash);
    }

    function cancelRequest(bytes32 requestId) external {
        FundedRequest storage request = _activeRequest(requestId);
        if (block.timestamp >= request.expiry) revert RequestDeadlinePassed();
        if (msg.sender != projects[request.projectId].owner) _requireExecutor(request.projectId);

        _releaseRequest(request, RequestStatus.Cancelled);
        emit RequestCancelled(request.projectId, requestId);
    }

    function expireRequest(bytes32 requestId) external {
        FundedRequest storage request = _activeRequest(requestId);
        if (block.timestamp < request.expiry) revert RequestDeadlineNotReached();

        _releaseRequest(request, RequestStatus.Expired);
        emit RequestExpired(request.projectId, requestId);
    }

    function convertRequestToOrder(
        bytes32 requestId,
        bytes32 orderSalt,
        address seller,
        uint256 amount,
        uint256 expiry,
        bytes32 termsHash
    ) external returns (bytes32 orderId) {
        FundedRequest storage request = _activeRequest(requestId);
        if (block.timestamp >= request.expiry) revert RequestDeadlinePassed();
        bytes32 projectId = request.projectId;
        AgentAuthorization storage authorization = _requireExecutor(projectId);

        if (seller == address(0) || seller == address(this)) revert InvalidSeller();
        if (amount > request.maxAmount) revert RequestAmountExceeded();
        if (block.timestamp >= expiry) revert OrderDeadlinePassed();
        if (termsHash == bytes32(0)) revert InvalidTermsHash();
        orderId = keccak256(abi.encode(projectId, orderSalt));
        if (escrowOrders[orderId].status != OrderStatus.None) revert OrderAlreadyExists();

        Project storage project = projects[projectId];
        _checkCommitmentCaps(authorization, amount, _consumedBudget(project) - request.maxAmount);

        uint256 releasedAmount = request.maxAmount - amount;
        project.reserved -= request.maxAmount;
        project.escrowed += amount;
        project.available += releasedAmount;
        request.status = RequestStatus.Converted;
        request.orderId = orderId;
        escrowOrders[orderId] = EscrowOrder(
            projectId,
            requestId,
            seller,
            amount,
            expiry,
            termsHash,
            OrderStatus.Escrowed
        );
        emit RequestConverted(projectId, requestId, orderId, amount, releasedAmount);
    }

    function confirmCollection(bytes32 orderId) external {
        EscrowOrder storage order = _escrowedOrder(orderId);
        Project storage project = _ownedProject(order.projectId);
        if (block.timestamp >= order.expiry) revert OrderDeadlinePassed();

        order.status = OrderStatus.Settled;
        project.escrowed -= order.amount;
        project.settled += order.amount;
        claimablePayments[order.seller] += order.amount;
        emit CollectionConfirmed(order.projectId, orderId, order.seller, order.amount);
    }

    function refundExpiredOrder(bytes32 orderId) external {
        EscrowOrder storage order = _escrowedOrder(orderId);
        if (block.timestamp < order.expiry) revert OrderDeadlineNotReached();

        order.status = OrderStatus.Refunded;
        Project storage project = projects[order.projectId];
        project.escrowed -= order.amount;
        project.available += order.amount;
        emit OrderRefunded(order.projectId, orderId, order.amount);
    }

    function claimPayment() external nonReentrant {
        uint256 amount = claimablePayments[msg.sender];
        if (amount == 0) revert NoPaymentToClaim();

        delete claimablePayments[msg.sender];
        _sendHbar(msg.sender, amount);
        emit PaymentClaimed(msg.sender, amount);
    }

    function withdrawAvailable(bytes32 projectId, uint256 amount) external nonReentrant {
        Project storage project = _ownedProject(projectId);
        if (amount == 0) revert InvalidAmount();
        if (amount > project.available) revert InsufficientAvailable();

        project.available -= amount;
        _sendHbar(project.owner, amount);
        emit Withdrawn(projectId, amount);
    }

    function _reserveCommitment(bytes32 projectId, uint256 amount) private {
        AgentAuthorization storage authorization = _requireExecutor(projectId);
        Project storage project = projects[projectId];
        _checkCommitmentCaps(authorization, amount, _consumedBudget(project));
        if (amount > project.available) revert InsufficientAvailable();

        project.available -= amount;
        project.reserved += amount;
    }

    function _consumedBudget(Project storage project) private view returns (uint256) {
        return project.reserved + project.escrowed + project.settled;
    }

    function _checkCommitmentCaps(
        AgentAuthorization storage authorization,
        uint256 amount,
        uint256 committed
    ) private view {
        if (amount == 0) revert InvalidAmount();
        if (amount > authorization.perCommitCap) revert PerCommitCapExceeded();
        uint256 totalCap = authorization.totalCap;
        if (committed > totalCap || amount > totalCap - committed) revert TotalCapExceeded();
    }

    function _requireExecutor(bytes32 projectId) private view returns (AgentAuthorization storage authorization) {
        authorization = authorizations[projectId];
        if (msg.sender != authorization.executor) revert UnauthorizedExecutor();
        if (block.timestamp >= authorization.expiry) revert AuthorizationExpired();
    }

    function _activeRequest(bytes32 requestId) private view returns (FundedRequest storage request) {
        request = fundedRequests[requestId];
        if (request.status != RequestStatus.Active) revert RequestNotActive();
    }

    function _escrowedOrder(bytes32 orderId) private view returns (EscrowOrder storage order) {
        order = escrowOrders[orderId];
        if (order.status != OrderStatus.Escrowed) revert OrderNotEscrowed();
    }

    function _releaseRequest(FundedRequest storage request, RequestStatus status) private {
        request.status = status;
        Project storage project = projects[request.projectId];
        project.reserved -= request.maxAmount;
        project.available += request.maxAmount;
    }

    function _ownedProject(bytes32 projectId) private view returns (Project storage project) {
        project = projects[projectId];
        if (project.owner == address(0)) revert UnknownProject();
        if (msg.sender != project.owner) revert NotProjectOwner();
    }

    function _sendHbar(address recipient, uint256 amount) private {
        (bool sent, ) = payable(recipient).call{ value: amount * nativeUnitsPerTinybar }("");
        if (!sent) revert WithdrawalFailed();
    }
}
