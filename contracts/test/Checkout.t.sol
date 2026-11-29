// SPDX-License-Identifier: MIT
pragma solidity 0.8.23;

import {Vm} from "forge-std/Vm.sol";
import {Base, IZoneToken} from "./Base.sol";
import {Checkout} from "../src/Checkout.sol";
import {Receipts} from "../src/Receipts.sol";
import {IFeed, IRouter} from "../src/interfaces/IQie.sol";

/// @dev A payee that calls back into the checkout when it is paid.
contract ReenteringPayee {
    Checkout internal immutable checkout;
    bool public reentered;

    constructor(Checkout c) {
        checkout = c;
    }

    receive() external payable {
        if (reentered) return; // re-enter once: without a guard the second payment would simply succeed
        reentered = true;
        Checkout.Pay memory p = Checkout.Pay({
            name: "", payee: address(this), ref: bytes32(0), memoHash: bytes32(0), affiliate: address(0)
        });
        checkout.payNative{value: 1}(p);
    }
}

contract RejectingPayee {
    receive() external payable {
        revert("no thanks");
    }
}

contract ForceSend {
    constructor(address payable to) payable {
        selfdestruct(to);
    }
}

contract CheckoutTest is Base {
    bytes32 internal constant REF = keccak256("page:momo/block:treat");

    // ───────── native ─────────

    function test_payNative_toName_paysOwnerInSameTransaction() public {
        uint256 ownerBefore = nameOwner.balance;
        vm.prank(payer);
        uint256 id = checkout.payNative{value: 100 ether}(pay(NAME, nameOwner, REF));

        assertEq(nameOwner.balance - ownerBefore, 99 ether, "owner gets 99%");
        assertEq(treasury.balance, 1 ether, "treasury gets 1%");
        assertEmpty();

        Receipts.Receipt memory r = receipts.get(id);
        assertEq(r.source, address(checkout));
        assertEq(r.payer, payer);
        assertEq(r.payee, nameOwner);
        assertEq(r.token, address(0));
        assertEq(r.amount, 100 ether);
        assertEq(r.fee, 1 ether);
        assertEq(r.time, block.timestamp);
        assertEq(r.ref, REF);
        assertTrue(receipts.hasPaid(address(checkout), payer, REF));
        assertEq(receipts.receivedCount(address(checkout), nameOwner), 1);
    }

    function test_payNative_toAddress_withoutName() public {
        address someone = makeAddr("someone");
        vm.prank(payer);
        checkout.payNative{value: 1 ether}(pay("", someone, bytes32(0)));
        assertEq(someone.balance, 0.99 ether);
        assertEmpty();
    }

    function testFuzz_payNative_everyWeiIsAccountedFor(uint96 amount) public {
        amount = uint96(bound(amount, 1, 500_000 ether));
        address someone = makeAddr("someone");
        vm.prank(payer);
        checkout.payNative{value: amount}(pay("", someone, REF));
        assertEq(someone.balance + treasury.balance, amount, "payee + fee = amount");
        assertEq(treasury.balance, uint256(amount) * 100 / 10_000);
        assertEmpty();
    }

    // ───────── C1, C2, C3 ─────────

    function test_C1_reverts_whenNameResolvesToSomeoneElse() public {
        address shown = makeAddr("shown on screen");
        vm.prank(payer);
        vm.expectRevert(abi.encodeWithSelector(Checkout.PayeeChanged.selector, nameOwner));
        checkout.payNative{value: 1 ether}(pay(NAME, shown, REF));
    }

    function test_C1_nameTransferredAfterPageShown_paymentRefused() public {
        address newOwner = makeAddr("new owner");
        address shown = nameOwner;
        vm.prank(nameOwner);
        IZoneToken(cfg.zone).transferFrom(nameOwner, newOwner, nameTokenId(NAME));

        vm.prank(payer);
        vm.expectRevert(abi.encodeWithSelector(Checkout.PayeeChanged.selector, newOwner));
        checkout.payNative{value: 1 ether}(pay(NAME, shown, REF));
        assertEq(newOwner.balance, 0);
        assertEq(payer.balance, 1_000_000 ether);
    }

    function test_C2_unknownName_reverts() public {
        vm.prank(payer);
        vm.expectRevert(Checkout.NameNotFound.selector);
        checkout.payNative{value: 1 ether}(pay("this-name-does-not-exist-9f3a1c", payer, REF));
    }

    function test_C2_upperCaseLabel_isNotFound() public {
        vm.prank(payer);
        vm.expectRevert(Checkout.NameNotFound.selector);
        checkout.payNative{value: 1 ether}(pay("ANISH", nameOwner, REF));
    }

    function test_C3_zeroPayments_revert() public {
        vm.startPrank(payer);
        vm.expectRevert(Checkout.Zero.selector);
        checkout.payNative{value: 0}(pay(NAME, nameOwner, REF));
        vm.expectRevert(Checkout.Zero.selector);
        checkout.payQusdc(pay(NAME, nameOwner, REF), 0);
        vm.expectRevert(Checkout.Zero.selector);
        checkout.paySwap{value: 1 ether}(pay(NAME, nameOwner, REF), 0);
        vm.stopPrank();
        assertEq(receipts.count(), 0);
    }

    function test_badPayee_zeroOrCheckoutItself_reverts() public {
        vm.startPrank(payer);
        vm.expectRevert(Checkout.BadPayee.selector);
        checkout.payNative{value: 1 ether}(pay("", address(0), REF));
        vm.expectRevert(Checkout.BadPayee.selector);
        checkout.payNative{value: 1 ether}(pay("", address(checkout), REF));
        vm.stopPrank();
    }

    // ───────── QUSDC ─────────

    function test_payQusdc_paysOwnerAndFee() public {
        deal(address(qusdc), payer, 50e6);
        uint256 ownerBefore = qusdc.balanceOf(nameOwner);
        vm.startPrank(payer);
        qusdc.approve(address(checkout), 5e6);
        uint256 id = checkout.payQusdc(pay(NAME, nameOwner, REF), 5e6);
        vm.stopPrank();

        assertEq(qusdc.balanceOf(nameOwner) - ownerBefore, 4.95e6);
        assertEq(qusdc.balanceOf(treasury), 0.05e6);
        assertEq(qusdc.balanceOf(payer), 45e6);
        assertEq(receipts.get(id).token, address(qusdc));
        assertEmpty();
    }

    function test_payQusdc_withoutApproval_reverts() public {
        deal(address(qusdc), payer, 50e6);
        vm.prank(payer);
        vm.expectRevert();
        checkout.payQusdc(pay(NAME, nameOwner, REF), 5e6);
        assertEq(receipts.count(), 0);
    }

    // ───────── swap: C4, C5 ─────────

    function test_paySwap_buysExactAmount_returnsChange() public {
        freshenFeed();
        (, uint256 quoted) = checkout.swapQuote(5e6);
        uint256 ownerBefore = qusdc.balanceOf(nameOwner);
        uint256 payerBefore = payer.balance;

        vm.prank(payer);
        checkout.paySwap{value: quoted * 2}(pay(NAME, nameOwner, REF), 5e6);

        assertEq(qusdc.balanceOf(nameOwner) - ownerBefore, 4.95e6, "owner gets exact QUSDC less the fee");
        assertEq(qusdc.balanceOf(treasury), 0.05e6);
        assertEq(payerBefore - payer.balance, quoted, "payer spent only the quote; change came back");
        assertEmpty();
    }

    function test_C4_swapAboveCap_reverts() public {
        freshenFeed();
        vm.prank(payer);
        vm.expectRevert(abi.encodeWithSelector(Checkout.SwapTooLarge.selector, 20e6 + 1, 20e6));
        checkout.paySwap{value: 100_000 ether}(pay(NAME, nameOwner, REF), 20e6 + 1);
    }

    function test_C4_poolPushedAwayFromFeed_swapRefused() public {
        freshenFeed();
        // Someone buys a large amount of QUSDC first, making the pool far more expensive than the feed says.
        address whale = makeAddr("whale");
        vm.deal(whale, 10_000_000 ether);
        address[] memory path = new address[](2);
        (path[0], path[1]) = (IRouter(cfg.router).WETH(), address(qusdc));
        vm.prank(whale);
        IRouter(cfg.router).swapETHForExactTokens{value: 10_000_000 ether}(2_000e6, path, whale, block.timestamp);

        (uint256 fair, uint256 quoted) = checkout.swapQuote(5e6);
        assertGt(quoted, fair * 108 / 100, "fixture: pool must be more than 8% above the feed");
        vm.prank(payer);
        vm.expectRevert(abi.encodeWithSelector(Checkout.TooExpensive.selector, fair, quoted));
        checkout.paySwap{value: quoted}(pay(NAME, nameOwner, REF), 5e6);
    }

    function test_C5_staleFeed_swapRefused() public {
        (,,, uint256 updatedAt,) = IFeed(cfg.feed).latestRoundData();
        // one second inside the limit the feed still counts; one second past it the swap is refused
        if (block.timestamp < updatedAt + 7 days) {
            vm.warp(updatedAt + 7 days);
            vm.prank(payer);
            checkout.paySwap{value: 1000 ether}(pay(NAME, nameOwner, REF), 5e6);
        }
        vm.warp(updatedAt + 7 days + 1);
        vm.prank(payer);
        vm.expectRevert(abi.encodeWithSelector(Checkout.FeedStale.selector, updatedAt));
        checkout.paySwap{value: 1000 ether}(pay(NAME, nameOwner, REF), 5e6);
    }

    function test_C6_badFeedAnswer_swapRefused() public {
        vm.mockCall(
            cfg.feed,
            abi.encodeWithSelector(IFeed.latestRoundData.selector),
            abi.encode(uint80(1), int256(0), block.timestamp, block.timestamp, uint80(1))
        );
        vm.prank(payer);
        vm.expectRevert(Checkout.FeedBad.selector);
        checkout.paySwap{value: 1000 ether}(pay(NAME, nameOwner, REF), 5e6);
    }

    function test_swap_valueBelowQuote_reverts_andPayerKeepsMoney() public {
        freshenFeed();
        (, uint256 quoted) = checkout.swapQuote(5e6);
        vm.prank(payer);
        vm.expectRevert(abi.encodeWithSelector(Checkout.ValueTooLow.selector, quoted));
        checkout.paySwap{value: quoted - 1}(pay(NAME, nameOwner, REF), 5e6);
        assertEq(payer.balance, 1_000_000 ether);
    }

    function test_nativePaymentsIgnoreTheFeed() public {
        vm.mockCallRevert(cfg.feed, abi.encodeWithSelector(IFeed.latestRoundData.selector), "feed down");
        vm.prank(payer);
        checkout.payNative{value: 1 ether}(pay(NAME, nameOwner, REF));
        assertEq(receipts.count(), 1);
    }

    // ───────── C7, C8, C9 ─────────

    function test_C7_reenteringPayee_cannotGetPaidTwice() public {
        ReenteringPayee bad = new ReenteringPayee(checkout);
        vm.deal(address(bad), 1 ether);
        vm.prank(payer);
        vm.expectRevert(abi.encodeWithSelector(Checkout.SendFailed.selector, address(bad)));
        checkout.payNative{value: 1 ether}(pay("", address(bad), REF));
        assertFalse(bad.reentered());
        assertEq(receipts.count(), 0, "the whole payment was undone");
        assertEq(payer.balance, 1_000_000 ether);
    }

    function test_C8_payeeThatRejectsMoney_paymentReverts_payerKeepsMoney() public {
        RejectingPayee r = new RejectingPayee();
        vm.prank(payer);
        vm.expectRevert(abi.encodeWithSelector(Checkout.SendFailed.selector, address(r)));
        checkout.payNative{value: 1 ether}(pay("", address(r), REF));
        assertEq(payer.balance, 1_000_000 ether);
        assertEq(treasury.balance, 0);
    }

    function test_C9_strangerCannotSendMoneyToTheCheckout() public {
        vm.prank(payer);
        (bool ok,) = address(checkout).call{value: 1 ether}("");
        assertFalse(ok, "plain transfers are refused");
    }

    function test_C9_forcedBalance_staysPut_andPaymentsStillWork() public {
        new ForceSend{value: 3 ether}(payable(address(checkout)));
        assertEq(address(checkout).balance, 3 ether);
        address someone = makeAddr("someone");
        vm.prank(payer);
        checkout.payNative{value: 10 ether}(pay("", someone, REF));
        assertEq(someone.balance, 9.9 ether, "payee gets exactly their payment");
        assertEq(address(checkout).balance, 3 ether, "forced money is neither paid out nor claimable");
    }

    // ───────── C11, C12: receipts ─────────

    function test_C11_receiptWrittenByAnotherContract_isNotACheckoutReceipt() public {
        address faker = makeAddr("faker");
        address buyer = makeAddr("buyer who never paid");
        vm.prank(faker);
        receipts.record(buyer, nameOwner, address(0), 1000 ether, 0, REF, bytes32(0));

        assertFalse(receipts.hasPaid(address(checkout), buyer, REF), "not trusted: written by another source");
        assertEq(receipts.receivedCount(address(checkout), nameOwner), 0);
        assertEq(receipts.get(1).source, faker, "the record names who wrote it, not who it claims paid");
        assertTrue(receipts.hasPaid(faker, buyer, REF), "it exists only under the faker's own source");
    }

    function test_C12_receiptForOneBlock_doesNotUnlockAnother() public {
        vm.prank(payer);
        checkout.payNative{value: 1 ether}(pay(NAME, nameOwner, REF));
        assertTrue(receipts.hasPaid(address(checkout), payer, REF));
        assertFalse(receipts.hasPaid(address(checkout), payer, keccak256("another block")));
        assertFalse(receipts.hasPaid(address(checkout), makeAddr("someone else"), REF));
    }

    function test_receipts_unknownId_reverts_andFeeAboveAmountRefused() public {
        vm.expectRevert(abi.encodeWithSelector(Receipts.NoSuchReceipt.selector, 7));
        receipts.get(7);
        vm.expectRevert(Receipts.AmountTooLarge.selector);
        receipts.record(payer, nameOwner, address(0), 1, 2, REF, bytes32(0));
    }

    // ───────── terms: shares and affiliates ─────────

    function test_terms_sharesAndAffiliate_paidInSameTransaction() public {
        address editor = makeAddr("editor");
        address affiliate = makeAddr("affiliate");
        address creator = makeAddr("creator");
        Checkout.Share[] memory shares = new Checkout.Share[](1);
        shares[0] = Checkout.Share({to: editor, bps: 2_000});
        vm.prank(creator);
        checkout.setTerms(REF, 1_000, shares);

        Checkout.Pay memory p = pay("", creator, REF);
        p.affiliate = affiliate;
        vm.prank(payer);
        checkout.payNative{value: 100 ether}(p);

        assertEq(treasury.balance, 1 ether);
        assertEq(affiliate.balance, 9.9 ether, "10% of the 99 after our fee");
        assertEq(editor.balance, 19.8 ether, "20% of the 99");
        assertEq(creator.balance, 69.3 ether, "the rest");
        assertEmpty();
    }

    function test_terms_onlyAffectThePayeeWhoSetThem() public {
        address thief = makeAddr("thief");
        Checkout.Share[] memory shares = new Checkout.Share[](1);
        shares[0] = Checkout.Share({to: thief, bps: 10_000});
        vm.prank(thief);
        checkout.setTerms(REF, 0, shares); // sets terms for payments to the thief, not to anyone else

        uint256 ownerBefore = nameOwner.balance;
        Checkout.Pay memory p = pay(NAME, nameOwner, REF);
        p.affiliate = thief;
        vm.prank(payer);
        checkout.payNative{value: 100 ether}(p);
        assertEq(thief.balance, 0, "an affiliate is paid nothing unless the payee offers a share");
        assertEq(nameOwner.balance - ownerBefore, 99 ether);
    }

    function test_terms_invalid_rejected() public {
        Checkout.Share[] memory over = new Checkout.Share[](2);
        over[0] = Checkout.Share({to: makeAddr("a"), bps: 6_000});
        over[1] = Checkout.Share({to: makeAddr("b"), bps: 3_000});
        vm.expectRevert(Checkout.BadTerms.selector);
        checkout.setTerms(REF, 1_001, over); // 100.01%

        Checkout.Share[] memory zeroTo = new Checkout.Share[](1);
        zeroTo[0] = Checkout.Share({to: address(0), bps: 1});
        vm.expectRevert(Checkout.BadTerms.selector);
        checkout.setTerms(REF, 0, zeroTo);

        Checkout.Share[] memory many = new Checkout.Share[](6);
        for (uint256 i; i < 6; ++i) {
            many[i] = Checkout.Share({to: address(uint160(100 + i)), bps: 1});
        }
        vm.expectRevert(Checkout.BadTerms.selector);
        checkout.setTerms(REF, 0, many);
    }

    function test_terms_canBeCleared_andAffiliateEqualToPayeeIsIgnored() public {
        address creator = makeAddr("creator");
        Checkout.Share[] memory shares = new Checkout.Share[](1);
        shares[0] = Checkout.Share({to: makeAddr("editor"), bps: 5_000});
        vm.startPrank(creator);
        checkout.setTerms(REF, 1_000, shares);
        checkout.setTerms(REF, 1_000, new Checkout.Share[](0));
        vm.stopPrank();
        assertEq(checkout.termsOf(creator, REF).shares.length, 0);

        Checkout.Pay memory p = pay("", creator, REF);
        p.affiliate = creator;
        vm.recordLogs();
        vm.prank(payer);
        checkout.payNative{value: 100 ether}(p);
        assertEq(creator.balance, 99 ether);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        for (uint256 i; i < logs.length; ++i) {
            assertTrue(logs[i].topics[0] != Checkout.Shared.selector, "no affiliate payout is recorded to the payee");
        }
    }

    function testFuzz_terms_neverPayOutMoreThanCameIn(uint96 amount, uint16 affBps, uint16 shareBps) public {
        amount = uint96(bound(amount, 1, 100_000 ether));
        affBps = uint16(bound(affBps, 0, 5_000));
        shareBps = uint16(bound(shareBps, 1, 5_000));
        address creator = makeAddr("creator");
        address editor = makeAddr("editor");
        address affiliate = makeAddr("affiliate");
        Checkout.Share[] memory shares = new Checkout.Share[](1);
        shares[0] = Checkout.Share({to: editor, bps: shareBps});
        vm.prank(creator);
        checkout.setTerms(REF, affBps, shares);

        Checkout.Pay memory p = pay("", creator, REF);
        p.affiliate = affiliate;
        vm.prank(payer);
        checkout.payNative{value: amount}(p);
        assertEq(creator.balance + editor.balance + affiliate.balance + treasury.balance, amount);
        assertEmpty();
    }

    // ───────── fixed settings ─────────

    function test_C10_settingsAreFixed() public view {
        assertEq(checkout.treasury(), treasury);
        assertEq(checkout.feeBps(), 100);
        assertEq(checkout.maxSwap(), 20e6);
        assertEq(checkout.maxDevBps(), 800);
        assertEq(checkout.maxFeedAge(), 7 days);
    }
}
