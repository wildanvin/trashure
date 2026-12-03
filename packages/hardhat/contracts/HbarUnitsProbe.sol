// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @notice Measures native value and balance on a test network.
contract HbarUnitsProbe {
    error NotOwner();
    error NoFunds();
    error WithdrawalFailed();

    event DepositObserved(uint256 value, uint256 balance);
    event WithdrawalObserved(uint256 amount, uint256 balance);

    address public immutable owner = msg.sender;

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    function deposit() external payable onlyOwner {
        if (msg.value == 0) revert NoFunds();
        emit DepositObserved(msg.value, address(this).balance);
    }

    function withdraw() external onlyOwner {
        uint256 amount = address(this).balance;
        if (amount == 0) revert NoFunds();

        (bool sent, ) = payable(owner).call{ value: amount }("");
        if (!sent) revert WithdrawalFailed();
        emit WithdrawalObserved(amount, address(this).balance);
    }
}
