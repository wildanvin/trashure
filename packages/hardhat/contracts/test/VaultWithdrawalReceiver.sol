// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import { TrashureProtocol } from "../TrashureProtocol.sol";

contract VaultWithdrawalReceiver {
    TrashureProtocol private immutable protocol;
    bytes32 public immutable projectId;
    bool private rejectPayment;
    bytes4 public nestedWithdrawalError;

    constructor(TrashureProtocol vault) {
        if (block.chainid != 31337) revert TrashureProtocol.UnsupportedChain(block.chainid);
        protocol = vault;
        projectId = vault.createProject(bytes32(0));
    }

    function deposit() external payable {
        protocol.deposit{ value: msg.value }(projectId);
    }

    function withdraw(uint256 amount, bool reject) external {
        rejectPayment = reject;
        protocol.withdrawAvailable(projectId, amount);
    }

    receive() external payable {
        require(!rejectPayment);
        try protocol.withdrawAvailable(projectId, 1) {} catch (bytes memory reason) {
            nestedWithdrawalError = bytes4(reason);
        }
    }
}
