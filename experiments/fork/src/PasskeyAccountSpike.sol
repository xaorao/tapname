// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice Experiment only. An account controlled by a P-256 key (the curve passkeys use).
/// Anyone may submit a signed call, so a relayer can pay the gas. The signature is checked by the
/// P-256 contract at 0x100. This signs a plain hash; a real passkey signs a WebAuthn envelope, which is not handled here.
contract PasskeyAccountSpike {
    address internal constant P256 = 0x0000000000000000000000000000000000000100;
    // secp256r1 group order, used to reject the malleable high-s twin of a signature
    uint256 internal constant N = 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551;

    uint256 public immutable x;
    uint256 public immutable y;
    uint256 public nonce;

    error BadSignature();
    error BadNonce();
    error Expired();
    error CallFailed(bytes reason);

    constructor(uint256 x_, uint256 y_) {
        (x, y) = (x_, y_);
    }

    function digest(address to, uint256 value, bytes calldata data, uint256 nonce_, uint256 deadline) public view returns (bytes32) {
        return sha256(abi.encode(block.chainid, address(this), to, value, keccak256(data), nonce_, deadline));
    }

    function execute(address to, uint256 value, bytes calldata data, uint256 deadline, uint256 r, uint256 s)
        external
        returns (bytes memory out)
    {
        if (block.timestamp > deadline) revert Expired();
        if (s > N / 2) revert BadSignature();
        bytes32 h = digest(to, value, data, nonce, deadline);
        (bool ok, bytes memory ret) = P256.staticcall(abi.encode(h, r, s, x, y));
        if (!ok || ret.length != 32 || abi.decode(ret, (uint256)) != 1) revert BadSignature();
        unchecked {
            ++nonce;
        }
        bool success;
        (success, out) = to.call{value: value}(data);
        if (!success) revert CallFailed(out);
    }

    receive() external payable {}
}
