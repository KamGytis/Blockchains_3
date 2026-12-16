// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

interface IRental {
    function reserve(uint256 _days) external payable;
    function cancelReservation() external;
    function withdraw() external;
}

/// @notice TIK TESTAMS. Piktavališkas nuomininkas: gavęs ETH iš withdraw(),
///         bando dar kartą iškviesti withdraw() (reentrancy ataka).
contract ReentrantRenter {
    IRental public immutable target;
    uint256 public reentryAttempts;
    bool public reentrySucceeded;

    constructor(address _target) {
        target = IRental(_target);
    }

    function reserveAndCancel(uint256 _days) external payable {
        target.reserve{value: msg.value}(_days);
        target.cancelReservation();
    }

    function attack() external {
        target.withdraw();
    }

    receive() external payable {
        if (reentryAttempts < 3) {
            reentryAttempts++;
            // Klaidą ignoruojam, kad išorinis withdraw() nesugriūtų – matysim, ar pakartotinis pavyko
            (bool ok, ) = address(target).call(abi.encodeWithSignature("withdraw()"));
            if (ok) reentrySucceeded = true;
        }
    }
}
