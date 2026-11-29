// SPDX-License-Identifier: MIT
pragma solidity 0.8.23;

import {Base, IZoneToken} from "./Base.sol";
import {Checkout} from "../src/Checkout.sol";
import {TapWallet} from "../src/account/TapWallet.sol";

import {IEntryPoint} from "account-abstraction/interfaces/IEntryPoint.sol";
import {UserOperation} from "account-abstraction/interfaces/UserOperation.sol";
import {CoinbaseSmartWallet} from "smart-wallet/CoinbaseSmartWallet.sol";
import {MultiOwnable} from "smart-wallet/MultiOwnable.sol";
import {WebAuthn} from "webauthn-sol/WebAuthn.sol";
import {Base64Url} from "FreshCryptoLib/utils/Base64Url.sol";
import {FCL_Elliptic_ZZ} from "FreshCryptoLib/FCL_elliptic.sol";

/// @notice The account stack end to end: EntryPoint, wallet, factory and paymaster, all deployed from source,
///         driven by P-256 keys signing in the exact WebAuthn form a browser produces.
contract WalletTest is Base {
    bytes32 internal constant REF = keccak256("page:momo/block:treat");
    // sha256("localhost"): the site a passkey is bound to
    bytes32 internal constant RP_ID_HASH = 0x49960de5880e8c687434170f6476605b8fe4aeb9a28632c7995cf3ba831d9763;
    bytes1 internal constant FLAG_UP = 0x01;
    bytes1 internal constant FLAG_UP_UV = 0x05;

    uint256 internal passkey = uint256(keccak256("passkey one"));
    uint256 internal passkey2 = uint256(keccak256("passkey two"));
    address internal relayer = makeAddr("relayer");

    IEntryPoint internal ep;
    TapWallet internal wallet; // counterfactual until the first operation
    bytes[] internal owners;

    function setUp() public override {
        super.setUp();
        ep = IEntryPoint(address(d.entryPoint));
        owners.push(pubKey(passkey));
        wallet = TapWallet(payable(d.factory.getAddress(owners, 0)));
        vm.deal(address(d.paymaster), 0);
        d.paymaster.deposit{value: 100 ether}();
        vm.deal(relayer, 10 ether);
    }

    // ───────── helpers ─────────

    function pubKey(uint256 key) internal pure returns (bytes memory) {
        (uint256 x, uint256 y) = vm.publicKeyP256(key);
        return abi.encode(x, y);
    }

    function initCode() internal view returns (bytes memory) {
        return abi.encodePacked(address(d.factory), abi.encodeCall(d.factory.createAccount, (owners, 0)));
    }

    function baseOp(bytes memory callData) internal view returns (UserOperation memory op) {
        op.sender = address(wallet);
        op.nonce = ep.getNonce(address(wallet), 0);
        op.initCode = address(wallet).code.length == 0 ? initCode() : bytes("");
        op.callData = callData;
        op.callGasLimit = 800_000;
        op.verificationGasLimit = 1_500_000;
        op.preVerificationGas = 60_000;
        op.maxFeePerGas = 2 gwei;
        op.maxPriorityFeePerGas = 1 gwei;
    }

    function sponsor(UserOperation memory op, uint256 signerKey, uint48 validUntil) internal view {
        op.paymasterAndData = abi.encodePacked(address(d.paymaster), abi.encode(validUntil, uint48(0)), new bytes(65));
        bytes32 h = d.paymaster.getHash(op, validUntil, 0);
        (uint8 v, bytes32 r, bytes32 s) =
            vm.sign(signerKey, keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", h)));
        op.paymasterAndData =
            abi.encodePacked(address(d.paymaster), abi.encode(validUntil, uint48(0)), abi.encodePacked(r, s, v));
    }

    /// @dev Signs `hash` the way a browser passkey does and wraps it for the wallet.
    function passkeySig(uint256 key, uint256 ownerIndex, bytes32 hash, bytes1 flags)
        internal
        pure
        returns (bytes memory)
    {
        string memory clientDataJSON = string.concat(
            '{"type":"webauthn.get","challenge":"',
            Base64Url.encode(abi.encode(hash)),
            '","origin":"http://localhost:3000","crossOrigin":false}'
        );
        bytes memory authenticatorData = abi.encodePacked(RP_ID_HASH, flags, uint32(0));
        bytes32 digest = sha256(abi.encodePacked(authenticatorData, sha256(bytes(clientDataJSON))));
        (bytes32 r, bytes32 s) = vm.signP256(key, digest);
        uint256 sLow = uint256(s) > FCL_Elliptic_ZZ.n / 2 ? FCL_Elliptic_ZZ.n - uint256(s) : uint256(s);
        WebAuthn.WebAuthnAuth memory auth = WebAuthn.WebAuthnAuth({
            authenticatorData: authenticatorData,
            clientDataJSON: clientDataJSON,
            challengeIndex: 23,
            typeIndex: 1,
            r: uint256(r),
            s: sLow
        });
        return
            abi.encode(CoinbaseSmartWallet.SignatureWrapper({ownerIndex: ownerIndex, signatureData: abi.encode(auth)}));
    }

    function signed(UserOperation memory op, uint256 key, uint256 ownerIndex, bytes1 flags)
        internal
        view
        returns (UserOperation memory)
    {
        op.signature = passkeySig(key, ownerIndex, ep.getUserOpHash(op), flags);
        return op;
    }

    function send(UserOperation memory op) internal {
        UserOperation[] memory ops = new UserOperation[](1);
        ops[0] = op;
        vm.prank(relayer, relayer);
        ep.handleOps(ops, payable(relayer));
    }

    function payCall(uint256 value) internal view returns (bytes memory) {
        return abi.encodeCall(
            CoinbaseSmartWallet.execute,
            (address(checkout), value, abi.encodeCall(Checkout.payNative, (pay(NAME, nameOwner, REF))))
        );
    }

    function sponsoredPay(uint256 value) internal view returns (UserOperation memory op) {
        op = baseOp(payCall(value));
        sponsor(op, sponsorKey, uint48(block.timestamp + 5 minutes));
        op = signed(op, passkey, 0, FLAG_UP_UV);
    }

    // ───────── the hero path ─────────

    function test_firstPayment_createsWallet_paysName_userPaysNoGas() public {
        vm.deal(address(wallet), 10 ether); // money sent to the address before the wallet exists
        uint256 ownerBefore = nameOwner.balance;
        uint256 depositBefore = ep.balanceOf(address(d.paymaster));

        send(sponsoredPay(10 ether));

        assertGt(address(wallet).code.length, 0, "wallet now exists at the predicted address");
        assertEq(wallet.ownerAtIndex(0), pubKey(passkey), "the passkey is its owner");
        assertEq(wallet.entryPoint(), address(ep));
        assertEq(nameOwner.balance - ownerBefore, 9.9 ether, "name owner paid in the same transaction");
        assertEq(address(wallet).balance, 0, "the wallet spent exactly the payment and no gas");
        assertLt(ep.balanceOf(address(d.paymaster)), depositBefore, "the sponsor paid the gas");
        assertTrue(receipts.hasPaid(address(checkout), address(wallet), REF), "the receipt belongs to the wallet");
        assertEmpty();
    }

    function test_secondPayment_reusesWallet() public {
        vm.deal(address(wallet), 10 ether);
        send(sponsoredPay(4 ether));
        send(sponsoredPay(6 ether));
        assertEq(receipts.count(), 2);
        assertEq(address(wallet).balance, 0);
    }

    function test_withoutSponsor_walletPaysItsOwnGas() public {
        vm.deal(address(wallet), 10 ether);
        UserOperation memory op = signed(baseOp(payCall(1 ether)), passkey, 0, FLAG_UP_UV);
        send(op);
        assertLt(address(wallet).balance, 9 ether, "payment plus gas left the wallet");
        assertEq(receipts.count(), 1);
    }

    // ───────── P1, P2, P3, P8: hostile signatures ─────────

    function test_P1_replayedOperation_refused() public {
        vm.deal(address(wallet), 10 ether);
        UserOperation memory op = sponsoredPay(1 ether);
        send(op);
        UserOperation[] memory ops = new UserOperation[](1);
        ops[0] = op;
        vm.prank(relayer, relayer);
        vm.expectRevert();
        ep.handleOps(ops, payable(relayer));
        assertEq(receipts.count(), 1, "paid once");
    }

    function test_P2_signatureFromAnotherKey_refused() public {
        vm.deal(address(wallet), 10 ether);
        UserOperation memory op = baseOp(payCall(1 ether));
        sponsor(op, sponsorKey, uint48(block.timestamp + 5 minutes));
        op = signed(op, passkey2, 0, FLAG_UP_UV); // not an owner
        expectFailedOp("AA24 signature error");
        sendExpectingRevert(op);
        assertEq(address(wallet).balance, 10 ether);
    }

    function test_P6_changedAmountAfterSigning_refused() public {
        vm.deal(address(wallet), 10 ether);
        UserOperation memory op = sponsoredPay(1 ether);
        op.callData = payCall(10 ether); // a relayer rewrites the call after the user signed
        vm.expectRevert();
        sendExpectingRevert(op);
        assertEq(address(wallet).balance, 10 ether);
    }

    function test_P8_presenceWithoutFaceOrFingerprint_refused() public {
        vm.deal(address(wallet), 10 ether);
        UserOperation memory op = baseOp(payCall(1 ether));
        sponsor(op, sponsorKey, uint48(block.timestamp + 5 minutes));
        op = signed(op, passkey, 0, FLAG_UP); // a valid signature, but the user was only present, not verified
        expectFailedOp("AA24 signature error");
        sendExpectingRevert(op);
    }

    function test_P3_operationForAnotherChain_refused() public {
        vm.deal(address(wallet), 10 ether);
        UserOperation memory op = sponsoredPay(1 ether);
        vm.chainId(1);
        vm.expectRevert();
        sendExpectingRevert(op);
    }

    function test_onlyOurEntryPoint_mayAskTheWalletToValidate() public {
        vm.deal(address(wallet), 10 ether);
        send(sponsoredPay(1 ether));
        UserOperation memory op = sponsoredPay(1 ether);
        vm.prank(makeAddr("another entry point"));
        vm.expectRevert(MultiOwnable.Unauthorized.selector);
        wallet.validateUserOp(op, bytes32(0), 0);
    }

    function test_stranger_cannotMoveWalletFunds() public {
        vm.deal(address(wallet), 10 ether);
        send(sponsoredPay(1 ether));
        address thief = makeAddr("thief");
        vm.startPrank(thief);
        vm.expectRevert(MultiOwnable.Unauthorized.selector);
        wallet.execute(thief, 9 ether, "");
        vm.expectRevert(MultiOwnable.Unauthorized.selector);
        wallet.addOwnerAddress(thief);
        vm.expectRevert(MultiOwnable.Unauthorized.selector);
        wallet.upgradeToAndCall(address(d.walletImplementation), "");
        vm.stopPrank();
        assertEq(address(wallet).balance, 9 ether);
    }

    function test_walletCannotBeInitialisedTwice_andImplementationIsLocked() public {
        vm.deal(address(wallet), 10 ether);
        send(sponsoredPay(1 ether));
        bytes[] memory mine = new bytes[](1);
        mine[0] = abi.encode(makeAddr("thief"));
        vm.expectRevert(CoinbaseSmartWallet.Initialized.selector);
        wallet.initialize(mine);
        vm.expectRevert(CoinbaseSmartWallet.Initialized.selector);
        d.walletImplementation.initialize(mine);
    }

    // ───────── sponsor (paymaster) ─────────

    function test_R1_sponsorshipSignedBySomeoneElse_refused() public {
        vm.deal(address(wallet), 10 ether);
        UserOperation memory op = baseOp(payCall(1 ether));
        sponsor(op, uint256(keccak256("not the sponsor")), uint48(block.timestamp + 5 minutes));
        op = signed(op, passkey, 0, FLAG_UP_UV);
        expectFailedOp("AA34 signature error");
        sendExpectingRevert(op);
    }

    function test_R1_sponsorshipForOneCall_cannotBeMovedToAnother() public {
        vm.deal(address(wallet), 10 ether);
        UserOperation memory op = baseOp(payCall(1 ether));
        sponsor(op, sponsorKey, uint48(block.timestamp + 5 minutes));
        // the user swaps in a different call after getting the sponsor's approval, and signs that
        op.callData = abi.encodeCall(CoinbaseSmartWallet.execute, (makeAddr("anywhere"), 5 ether, ""));
        op = signed(op, passkey, 0, FLAG_UP_UV);
        expectFailedOp("AA34 signature error");
        sendExpectingRevert(op);
    }

    function test_R2_expiredSponsorship_refused() public {
        vm.deal(address(wallet), 10 ether);
        UserOperation memory op = sponsoredPay(1 ether);
        vm.warp(block.timestamp + 5 minutes + 1);
        expectFailedOp("AA32 paymaster expired or not due");
        sendExpectingRevert(op);
    }

    function test_sponsorDeposit_onlyOwnerCanWithdraw() public {
        vm.prank(makeAddr("thief"));
        vm.expectRevert("Ownable: caller is not the owner");
        d.paymaster.withdrawTo(payable(makeAddr("thief")), 1 ether);
    }

    // ───────── P7: more than one key ─────────

    function test_P7_addSecondPasskey_thenPayWithIt_thenRemoveTheFirst() public {
        vm.deal(address(wallet), 10 ether);
        send(sponsoredPay(1 ether));

        (uint256 x2, uint256 y2) = vm.publicKeyP256(passkey2);
        UserOperation memory add = baseOp(
            abi.encodeCall(
                CoinbaseSmartWallet.execute,
                (address(wallet), 0, abi.encodeCall(MultiOwnable.addOwnerPublicKey, (bytes32(x2), bytes32(y2))))
            )
        );
        sponsor(add, sponsorKey, uint48(block.timestamp + 5 minutes));
        send(signed(add, passkey, 0, FLAG_UP_UV));
        assertTrue(wallet.isOwnerPublicKey(bytes32(x2), bytes32(y2)), "second passkey added");

        UserOperation memory op = baseOp(payCall(1 ether));
        sponsor(op, sponsorKey, uint48(block.timestamp + 5 minutes));
        send(signed(op, passkey2, 1, FLAG_UP_UV));
        assertEq(receipts.count(), 2, "second passkey can pay");

        UserOperation memory rm = baseOp(
            abi.encodeCall(
                CoinbaseSmartWallet.execute,
                (address(wallet), 0, abi.encodeCall(MultiOwnable.removeOwnerAtIndex, (0, pubKey(passkey))))
            )
        );
        sponsor(rm, sponsorKey, uint48(block.timestamp + 5 minutes));
        send(signed(rm, passkey2, 1, FLAG_UP_UV));
        assertEq(wallet.ownerCount(), 1, "lost device removed");

        UserOperation memory old = baseOp(payCall(1 ether));
        sponsor(old, sponsorKey, uint48(block.timestamp + 5 minutes));
        old = signed(old, passkey, 0, FLAG_UP_UV);
        vm.expectRevert();
        sendExpectingRevert(old);
        assertEq(receipts.count(), 2, "the removed passkey can no longer pay");
    }

    // ───────── a wallet can hold a .qie name ─────────

    function test_walletReceivesName_thenIsPaidByName() public {
        vm.deal(address(wallet), 10 ether);
        send(sponsoredPay(1 ether)); // deploy the wallet
        vm.prank(nameOwner);
        IZoneToken(cfg.zone).safeTransferFrom(nameOwner, address(wallet), nameTokenId(NAME));
        assertEq(zone.domainOwnerByName(NAME, "qie"), address(wallet));

        uint256 before = address(wallet).balance;
        vm.prank(payer);
        checkout.payNative{value: 5 ether}(pay(NAME, address(wallet), REF));
        assertEq(address(wallet).balance - before, 4.95 ether);
    }

    // ───────── plumbing ─────────

    function expectFailedOp(string memory reason) internal {
        vm.expectRevert(abi.encodeWithSelector(IEntryPoint.FailedOp.selector, 0, reason));
    }

    function sendExpectingRevert(UserOperation memory op) internal {
        UserOperation[] memory ops = new UserOperation[](1);
        ops[0] = op;
        vm.prank(relayer, relayer);
        ep.handleOps(ops, payable(relayer));
    }
}
