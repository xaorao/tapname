// SPDX-License-Identifier: MIT
pragma solidity 0.8.23;

/// @notice Sending native QIE to someone who must not be able to stop the transaction they are paid in.
library Send {
    /// @dev The most gas a receiver is given. Enough for an ordinary wallet or a smart account to accept money
    ///      (a passkey account uses about 10,000), and a bound on what a hostile receiver can burn.
    uint256 internal constant GAS = 100_000;
    /// @dev What the caller must still hold before a send, so that `GAS` really reaches the receiver (a call can
    ///      pass on at most 63/64 of what is left) and enough remains to record the outcome.
    uint256 internal constant GAS_NEEDED = 150_000;

    error NotEnoughGas();

    /// @notice Tries to send `amount` to `to`. Returns false if the receiver refuses it or runs out of gas.
    /// @dev The receiver gets at most `GAS`, and nothing it returns is copied, so it cannot make the caller fail by
    ///      burning gas or by returning a huge answer. Reverts if too little gas is left to give the receiver its
    ///      full allowance: otherwise whoever sends the transaction could starve the receiver on purpose and
    ///      turn a delivery into a debt.
    function tryNative(address to, uint256 amount) internal returns (bool ok) {
        if (gasleft() < GAS_NEEDED) revert NotEnoughGas();
        uint256 g = GAS;
        assembly ("memory-safe") {
            ok := call(g, to, amount, 0, 0, 0, 0)
        }
    }
}
