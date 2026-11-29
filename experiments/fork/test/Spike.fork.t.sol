// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test, console2} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {CheckoutSpike, IRouter, IZone, IFeed} from "../src/CheckoutSpike.sol";
import {PasskeyAccountSpike} from "../src/PasskeyAccountSpike.sol";

/// Runs against a fork of QIE mainnet (chain 1990). Nothing is sent to the real chain.
contract SpikeForkTest is Test {
    IERC20 constant QUSDC = IERC20(0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5);
    IRouter constant ROUTER = IRouter(0x08cd2e72e156D8563B4351eb4065C262A9f553Ef);
    IZone constant ZONE = IZone(0x9aab56e7727af53A3131985BFB16d845319b7bdc);
    IFeed constant FEED = IFeed(0x3Bc617cF3A4Bb77003e4c556B87b13D556903D17);
    uint256 constant N = 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551;

    CheckoutSpike checkout;
    address treasury = makeAddr("treasury");
    address payer = makeAddr("payer");
    address relayer = makeAddr("relayer");
    address owner; // owner of anish.qie on mainnet
    string constant NAME = "anish";
    bytes32 constant TIP = keccak256("tip");

    function setUp() public {
        vm.createSelectFork("qie");
        assertEq(block.chainid, 1990);
        checkout = new CheckoutSpike(QUSDC, ROUTER, ZONE, FEED, treasury, 100, 1500, 48 hours);
        owner = ZONE.domainOwnerByName(NAME, "qie");
        vm.deal(payer, 10_000 ether);
    }

    function _buyQusdc(address who, uint256 amount) internal {
        address[] memory path = new address[](2);
        (path[0], path[1]) = (ROUTER.WETH(), address(QUSDC));
        uint256 need = ROUTER.getAmountsIn(amount, path)[0];
        vm.prank(who);
        ROUTER.swapETHForExactTokens{value: need}(amount, path, who, block.timestamp);
    }

    function test_resolve_real_name() public view {
        assertEq(checkout.resolve(NAME), owner);
        assertTrue(owner != address(0));
    }

    function test_unknown_name_reverts() public {
        vm.expectRevert(CheckoutSpike.NameNotFound.selector);
        checkout.resolve("zzzznotreal12345");
    }

    function test_uppercase_name_is_not_found() public {
        vm.expectRevert(CheckoutSpike.NameNotFound.selector);
        checkout.resolve("ANISH");
    }

    function test_pay_qusdc_owner_paid_same_tx_with_receipt() public {
        _buyQusdc(payer, 5e6);
        uint256 ownerBefore = QUSDC.balanceOf(owner);
        vm.startPrank(payer);
        QUSDC.approve(address(checkout), 5e6);
        uint256 g = gasleft();
        uint256 id = checkout.payQusdc(NAME, owner, 5e6, TIP, "thanks");
        console2.log("gas payQusdc", g - gasleft());
        vm.stopPrank();
        assertEq(QUSDC.balanceOf(owner) - ownerBefore, 4_950_000); // 1% fee
        assertEq(QUSDC.balanceOf(treasury), 50_000);
        assertEq(QUSDC.balanceOf(address(checkout)), 0); // nothing held
        assertEq(checkout.receiptOf(payer, TIP), id);
    }

    function test_pay_native_owner_paid_same_tx() public {
        uint256 ownerBefore = owner.balance;
        vm.prank(payer);
        uint256 g = gasleft();
        checkout.payNative{value: 10 ether}(NAME, owner, TIP, "");
        console2.log("gas payNative", g - gasleft());
        assertEq(owner.balance - ownerBefore, 9.9 ether);
        assertEq(address(checkout).balance, 0);
    }

    function test_pay_swap_small_amount() public {
        uint256 ownerBefore = QUSDC.balanceOf(owner);
        uint256 payerBefore = payer.balance;
        vm.prank(payer);
        uint256 g = gasleft();
        checkout.paySwap{value: 100 ether}(NAME, owner, 1e6, TIP, "");
        console2.log("gas paySwap", g - gasleft());
        assertEq(QUSDC.balanceOf(owner) - ownerBefore, 990_000);
        assertEq(address(checkout).balance, 0); // change returned
        assertEq(QUSDC.balanceOf(address(checkout)), 0);
        console2.log("QIE spent for 1 QUSDC (wei)", payerBefore - payer.balance);
    }

    function test_swap_refused_when_price_far_from_feed() public {
        CheckoutSpike strict = new CheckoutSpike(QUSDC, ROUTER, ZONE, FEED, treasury, 100, 1, 48 hours);
        vm.prank(payer);
        vm.expectRevert(); // TooExpensive: the pool charges more than 0.01% over the feed
        strict.paySwap{value: 100 ether}(NAME, owner, 1e6, TIP, "");
    }

    function test_swap_refused_when_feed_is_stale() public {
        CheckoutSpike fresh = new CheckoutSpike(QUSDC, ROUTER, ZONE, FEED, treasury, 100, 1500, 1);
        vm.warp(block.timestamp + 1 days);
        vm.prank(payer);
        vm.expectRevert(CheckoutSpike.FeedStale.selector);
        fresh.paySwap{value: 100 ether}(NAME, owner, 1e6, TIP, "");
    }

    function test_wrong_expected_payee_reverts() public {
        vm.prank(payer);
        vm.expectRevert(abi.encodeWithSelector(CheckoutSpike.PayeeChanged.selector, owner));
        checkout.payNative{value: 1 ether}(NAME, address(0xBEEF), TIP, "");
    }

    function test_zero_payment_reverts() public {
        vm.prank(payer);
        vm.expectRevert(CheckoutSpike.Zero.selector);
        checkout.payNative{value: 0}(NAME, owner, TIP, "");
    }

    function test_feed_age_now() public view {
        (, int256 answer,, uint256 updatedAt,) = FEED.latestRoundData();
        console2.log("QIE feed answer (8dp)", uint256(answer));
        console2.log("QIE feed age seconds", block.timestamp - updatedAt);
    }

    // ---- passkey account, gas paid by a relayer ----

    function _sign(uint256 pk, bytes32 h) internal pure returns (uint256 r, uint256 s) {
        (bytes32 r_, bytes32 s_) = vm.signP256(pk, h);
        (r, s) = (uint256(r_), uint256(s_));
        if (s > N / 2) s = N - s;
    }

    /// QIE has the P-256 contract at 0x100. The local test EVM only has it under the `p256` profile (Osaka rules),
    /// so these two tests are skipped elsewhere. The real contract on QIE mainnet was checked by direct calls.
    function _p256Available() internal view returns (bool) {
        (uint256 x, uint256 y) = vm.publicKeyP256(1);
        bytes32 h = sha256("probe");
        (bytes32 r, bytes32 s) = vm.signP256(1, h);
        (bool ok, bytes memory ret) = address(0x100).staticcall(abi.encode(h, r, s, x, y));
        return ok && ret.length == 32;
    }

    function test_passkey_account_pays_through_relayer() public {
        if (!_p256Available()) return vm.skip(true);
        uint256 pk = 0xA11CE;
        (uint256 x, uint256 y) = vm.publicKeyP256(pk);
        PasskeyAccountSpike acct = new PasskeyAccountSpike(x, y);
        vm.deal(address(acct), 50 ether);
        vm.deal(relayer, 1 ether);

        bytes memory data = abi.encodeCall(checkout.payNative, (NAME, owner, TIP, "from a passkey"));
        uint256 deadline = block.timestamp + 10 minutes;
        (uint256 r, uint256 s) = _sign(pk, acct.digest(address(checkout), 5 ether, data, 0, deadline));

        uint256 ownerBefore = owner.balance;
        vm.prank(relayer);
        uint256 g = gasleft();
        acct.execute(address(checkout), 5 ether, data, deadline, r, s);
        console2.log("gas passkey execute + payNative", g - gasleft());
        assertEq(owner.balance - ownerBefore, 4.95 ether);
        assertEq(acct.nonce(), 1);

        // the same signature cannot be replayed
        vm.prank(relayer);
        vm.expectRevert(PasskeyAccountSpike.BadSignature.selector);
        acct.execute(address(checkout), 5 ether, data, deadline, r, s);
    }

    function test_passkey_wrong_key_rejected() public {
        if (!_p256Available()) return vm.skip(true);
        (uint256 x, uint256 y) = vm.publicKeyP256(0xA11CE);
        PasskeyAccountSpike acct = new PasskeyAccountSpike(x, y);
        vm.deal(address(acct), 1 ether);
        bytes memory data = "";
        uint256 deadline = block.timestamp + 10 minutes;
        (uint256 r, uint256 s) = _sign(0xB0B, acct.digest(payer, 1 ether, data, 0, deadline));
        vm.expectRevert(PasskeyAccountSpike.BadSignature.selector);
        acct.execute(payer, 1 ether, data, deadline, r, s);
    }
}
