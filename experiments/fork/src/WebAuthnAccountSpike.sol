// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {WebAuthn} from "solady/utils/WebAuthn.sol";

/// @notice Experiment only. An account controlled by a real browser passkey.
/// The passkey signs a WebAuthn assertion whose challenge is this account's digest of the call.
/// Anyone may submit it, so a relayer can pay the gas.
contract WebAuthnAccountSpike {
    bytes32 public immutable x;
    bytes32 public immutable y;
    /// @notice sha256 of the web address the passkey belongs to. A passkey made for another site cannot be used here.
    bytes32 public immutable rpIdHash;
    uint256 public nonce;

    error BadSignature();
    error WrongSite();
    error Expired();
    error CallFailed(bytes reason);

    constructor(bytes32 x_, bytes32 y_, bytes32 rpIdHash_) {
        (x, y, rpIdHash) = (x_, y_, rpIdHash_);
    }

    function digest(address to, uint256 value, bytes calldata data, uint256 nonce_, uint256 deadline) public view returns (bytes32) {
        return sha256(abi.encode(block.chainid, address(this), to, value, keccak256(data), nonce_, deadline));
    }

    function execute(address to, uint256 value, bytes calldata data, uint256 deadline, WebAuthn.WebAuthnAuth calldata auth)
        external
        returns (bytes memory out)
    {
        if (block.timestamp > deadline) revert Expired();
        if (auth.authenticatorData.length < 37 || bytes32(auth.authenticatorData[0:32]) != rpIdHash) revert WrongSite();
        bytes32 h = digest(to, value, data, nonce, deadline);
        // user verification (face, fingerprint or PIN) is required, not only presence
        if (!WebAuthn.verify(abi.encodePacked(h), true, auth, x, y)) revert BadSignature();
        unchecked {
            ++nonce;
        }
        bool success;
        (success, out) = to.call{value: value}(data);
        if (!success) revert CallFailed(out);
    }

    receive() external payable {}
}
