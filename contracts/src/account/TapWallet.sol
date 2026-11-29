// SPDX-License-Identifier: MIT
pragma solidity 0.8.23;

import {CoinbaseSmartWallet} from "smart-wallet/CoinbaseSmartWallet.sol";
import {SignatureCheckerLib} from "solady/utils/SignatureCheckerLib.sol";
import {WebAuthn} from "webauthn-sol/WebAuthn.sol";

/// @title TapWallet
/// @notice A passkey-owned smart account: the Coinbase Smart Wallet with two changes.
///         1. The EntryPoint it trusts is set at deployment, because QIE has no EntryPoint at the usual address.
///         2. A passkey signature must carry user verification (face, fingerprint or device PIN), not only presence.
/// @dev Everything else (owners, batching, ERC-1271, token receiving, owner-only upgrade) is inherited unchanged.
contract TapWallet is CoinbaseSmartWallet {
    /// @notice The ERC-4337 v0.6 EntryPoint this wallet accepts operations from.
    address private immutable ENTRY_POINT;

    error EntryPointRequired();

    constructor(address entryPoint_) {
        if (entryPoint_.code.length == 0) revert EntryPointRequired();
        ENTRY_POINT = entryPoint_;
    }

    /// @inheritdoc CoinbaseSmartWallet
    function entryPoint() public view override returns (address) {
        return ENTRY_POINT;
    }

    /// @dev Same checks as the parent, except `requireUV` is true for passkey owners.
    function _isValidSignature(bytes32 hash, bytes calldata signature) internal view override returns (bool) {
        SignatureWrapper memory sigWrapper = abi.decode(signature, (SignatureWrapper));
        bytes memory ownerBytes = ownerAtIndex(sigWrapper.ownerIndex);

        if (ownerBytes.length == 32) {
            if (uint256(bytes32(ownerBytes)) > type(uint160).max) {
                revert InvalidEthereumAddressOwner(ownerBytes);
            }

            address owner;
            assembly ("memory-safe") {
                owner := mload(add(ownerBytes, 32))
            }

            return SignatureCheckerLib.isValidSignatureNow(owner, hash, sigWrapper.signatureData);
        }

        if (ownerBytes.length == 64) {
            (uint256 x, uint256 y) = abi.decode(ownerBytes, (uint256, uint256));

            WebAuthn.WebAuthnAuth memory auth = abi.decode(sigWrapper.signatureData, (WebAuthn.WebAuthnAuth));

            return WebAuthn.verify({challenge: abi.encode(hash), requireUV: true, webAuthnAuth: auth, x: x, y: y});
        }

        revert InvalidOwnerBytesLength(ownerBytes);
    }
}
