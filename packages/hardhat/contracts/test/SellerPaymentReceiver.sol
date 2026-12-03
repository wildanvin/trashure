// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import { TrashureProtocol } from "../TrashureProtocol.sol";

contract SellerPaymentReceiver {
    TrashureProtocol private immutable protocol;
    bool private rejectPayment;
    bytes4 public nestedClaimError;

    constructor(TrashureProtocol vault) {
        if (block.chainid != 31337) revert TrashureProtocol.UnsupportedChain(block.chainid);
        protocol = vault;
    }

    function claim(bool reject) external {
        rejectPayment = reject;
        protocol.claimPayment();
    }

    receive() external payable {
        require(!rejectPayment);
        try protocol.claimPayment() {} catch (bytes memory reason) {
            nestedClaimError = bytes4(reason);
        }
    }
}
