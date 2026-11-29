// SPDX-License-Identifier: MIT
pragma solidity 0.8.23;

import {Base} from "./Base.sol";
import {Escrow} from "../src/Escrow.sol";
import {Receipts} from "../src/Receipts.sol";

/// @dev A buyer that refuses refunds and tries to re-enter when paid.
contract AwkwardBuyer {
    Escrow internal immutable escrow;
    bool public refuse = true;
    uint256 public deal;

    constructor(Escrow e) {
        escrow = e;
    }

    function open(address seller, uint40 expiresAt) external payable {
        deal = escrow.open{value: msg.value}(seller, bytes32(0), bytes32(0), 0, 0, expiresAt);
    }

    function accept() external {
        refuse = false;
    }

    function collect() external {
        escrow.withdraw();
    }

    receive() external payable {
        if (refuse) revert("no");
    }
}

/// @dev A seller that refuses to be paid.
contract RefusingSeller {
    receive() external payable {
        revert("no");
    }
}

/// @dev A seller that, while being paid for one deal, calls back in to settle another.
contract GreedySeller {
    Escrow internal immutable escrow;
    uint256 public deal;
    uint256 public other;
    bool internal entered;

    constructor(Escrow e) {
        escrow = e;
    }

    function watch(uint256 id, uint256 otherId) external {
        deal = id;
        other = otherId;
    }

    function claim() external {
        escrow.claim(deal);
    }

    receive() external payable {
        if (entered) return;
        entered = true;
        escrow.claim(other);
    }
}

contract EscrowTest is Base {
    bytes32 internal constant REF = keccak256("booking:thu-15:00");
    Escrow internal escrow;
    address internal buyer = makeAddr("buyer");
    address internal seller = makeAddr("seller");
    address internal stranger = makeAddr("stranger");
    uint40 internal t0;

    function setUp() public override {
        super.setUp();
        escrow = d.escrow;
        vm.deal(buyer, 1_000 ether);
        t0 = uint40(block.timestamp);
    }

    /// A booking: cancel until a day before, the seller may collect after the slot, refunded if nobody acts.
    function booking() internal returns (uint256 id) {
        vm.prank(buyer);
        id = escrow.open{value: 100 ether}(seller, REF, bytes32(0), t0 + 1 days, t0 + 2 days, t0 + 30 days);
    }

    /// A request: only the buyer can release; refunded at the deadline.
    function request() internal returns (uint256 id) {
        vm.prank(buyer);
        id = escrow.open{value: 100 ether}(seller, REF, bytes32(0), 0, 0, t0 + 7 days);
    }

    function assertSettled() internal view {
        assertEq(address(escrow).balance, 0, "escrow holds nothing after every deal is settled");
    }

    // ───────── opening ─────────

    function test_open_holdsTheMoney_andRecordsTheClocks() public {
        uint256 id = booking();
        assertEq(address(escrow).balance, 100 ether);
        Escrow.Deal memory x = escrow.get(id);
        assertEq(x.buyer, buyer);
        assertEq(x.seller, seller);
        assertEq(x.amount, 100 ether);
        assertEq(uint8(x.state), uint8(Escrow.State.Open));
        assertEq(x.cancelBy, t0 + 1 days);
        assertEq(x.releaseAt, t0 + 2 days);
        assertEq(x.expiresAt, t0 + 30 days);
        assertEq(x.ref, REF);
        assertEq(receipts.count(), 0, "no receipt until the seller is actually paid");
    }

    function test_open_rejectsNonsense() public {
        vm.startPrank(buyer);
        vm.expectRevert(Escrow.Zero.selector);
        escrow.open{value: 0}(seller, REF, bytes32(0), 0, 0, t0 + 1 days);
        vm.expectRevert(Escrow.BadSeller.selector);
        escrow.open{value: 1 ether}(address(0), REF, bytes32(0), 0, 0, t0 + 1 days);
        vm.expectRevert(Escrow.BadSeller.selector);
        escrow.open{value: 1 ether}(buyer, REF, bytes32(0), 0, 0, t0 + 1 days);
        vm.expectRevert(Escrow.BadSeller.selector);
        escrow.open{value: 1 ether}(address(escrow), REF, bytes32(0), 0, 0, t0 + 1 days);
        vm.expectRevert(Escrow.BadClocks.selector); // already expired
        escrow.open{value: 1 ether}(seller, REF, bytes32(0), 0, 0, t0);
        vm.expectRevert(Escrow.BadClocks.selector); // longer than a year
        escrow.open{value: 1 ether}(seller, REF, bytes32(0), 0, 0, t0 + 367 days);
        vm.expectRevert(Escrow.BadClocks.selector); // the seller could never claim before it expires
        escrow.open{value: 1 ether}(seller, REF, bytes32(0), 0, t0 + 3 days, t0 + 2 days);
        vm.expectRevert(Escrow.BadClocks.selector); // cancel window outlasting the seller's claim time
        escrow.open{value: 1 ether}(seller, REF, bytes32(0), t0 + 3 days, t0 + 2 days, t0 + 9 days);
        vm.stopPrank();
        assertEq(address(escrow).balance, 0);
    }

    // ───────── E1: the seller cannot take the money early ─────────

    function test_E1_sellerCannotClaimBeforeTheReleaseTime() public {
        uint256 id = booking();
        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(Escrow.TooEarly.selector, t0 + 2 days));
        escrow.claim(id);
        vm.warp(t0 + 2 days - 1);
        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(Escrow.TooEarly.selector, t0 + 2 days));
        escrow.claim(id);
    }

    function test_E1_sellerCannotClaimADealThatOnlyTheBuyerCanRelease() public {
        uint256 id = request();
        vm.warp(t0 + 6 days);
        vm.prank(seller);
        vm.expectRevert(Escrow.NoClaim.selector);
        escrow.claim(id);
        vm.prank(seller);
        vm.expectRevert(Escrow.NotBuyer.selector);
        escrow.release(id);
    }

    function test_E1_strangerCannotReleaseClaimCancelOrRefund() public {
        uint256 id = booking();
        vm.warp(t0 + 3 days);
        vm.startPrank(stranger);
        vm.expectRevert(Escrow.NotBuyer.selector);
        escrow.release(id);
        vm.expectRevert(Escrow.NotBuyer.selector);
        escrow.cancel(id);
        vm.expectRevert(Escrow.NotSeller.selector);
        escrow.refund(id);
        vm.expectRevert(abi.encodeWithSelector(Escrow.TooEarly.selector, t0 + 30 days));
        escrow.expire(id);
        vm.stopPrank();
        assertEq(address(escrow).balance, 100 ether);
    }

    // ───────── paying the seller ─────────

    /// @dev Once the release time has come, anyone may trigger the payout, and it can only pay the seller. A seller
    ///      who is away is still paid; whoever triggers it gets nothing.
    function test_anyoneMayTriggerADuePayout_andItPaysOnlyTheSeller() public {
        uint256 id = booking();
        vm.warp(t0 + 2 days);
        uint256 sellerBefore = seller.balance;
        uint256 strangerBefore = stranger.balance;
        vm.prank(stranger);
        escrow.claim(id);
        assertEq(seller.balance - sellerBefore, 99 ether);
        assertEq(stranger.balance, strangerBefore);
        assertEq(address(escrow).balance, 0);
        assertEq(receipts.get(receipts.count()).payee, seller);
        assertEq(receipts.get(receipts.count()).payer, buyer);
    }

    function test_buyerReleases_sellerPaidLessTheFee_receiptWritten() public {
        uint256 id = request();
        vm.prank(buyer);
        escrow.release(id);
        assertEq(seller.balance, 99 ether);
        assertEq(treasury.balance, 1 ether);
        assertSettled();
        Receipts.Receipt memory r = receipts.get(1);
        assertEq(r.source, address(escrow));
        assertEq(r.payer, buyer);
        assertEq(r.payee, seller);
        assertEq(r.amount, 100 ether);
        assertEq(r.fee, 1 ether);
        assertEq(r.ref, REF);
        assertTrue(receipts.hasPaid(address(escrow), buyer, REF));
        assertFalse(receipts.hasPaid(address(checkout), buyer, REF), "an escrow receipt is not a checkout receipt");
    }

    function test_E2_sellerClaimsAfterTheReleaseTime_evenIfTheBuyerNeverConfirms() public {
        uint256 id = booking();
        vm.warp(t0 + 2 days);
        vm.prank(seller);
        escrow.claim(id);
        assertEq(seller.balance, 99 ether);
        assertSettled();
    }

    // ───────── refunding the buyer ─────────

    function test_buyerCancelsInTime_getsEverythingBack() public {
        uint256 id = booking();
        vm.warp(t0 + 1 days - 1);
        vm.prank(buyer);
        escrow.cancel(id);
        assertEq(buyer.balance, 1_000 ether);
        assertEq(treasury.balance, 0, "no fee on a refund");
        assertSettled();
        assertEq(receipts.count(), 0);
    }

    function test_buyerCannotCancelAfterTheCancelTime() public {
        uint256 id = booking();
        vm.warp(t0 + 1 days);
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(Escrow.TooLateToCancel.selector, t0 + 1 days));
        escrow.cancel(id);
        uint256 r = request(); // a deal with no cancel time cannot be cancelled by the buyer at all
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(Escrow.TooLateToCancel.selector, 0));
        escrow.cancel(r);
    }

    function test_sellerRefundsAtAnyTime() public {
        uint256 id = booking();
        vm.warp(t0 + 10 days);
        vm.prank(seller);
        escrow.refund(id);
        assertEq(buyer.balance, 1_000 ether);
        assertSettled();
    }

    function test_E3_anyoneCanSendAnExpiredDealBackToTheBuyer() public {
        uint256 id = request();
        vm.warp(t0 + 7 days);
        vm.prank(stranger);
        escrow.expire(id);
        assertEq(buyer.balance, 1_000 ether);
        assertEq(stranger.balance, 0, "whoever triggers it gets nothing");
        assertSettled();
    }

    function test_E3_afterExpiryTheSellerCanStillClaimUntilSomeoneExpiresIt_thenNobodyCan() public {
        uint256 id = booking();
        vm.warp(t0 + 31 days);
        escrow.expire(id);
        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(Escrow.NotOpen.selector, id));
        escrow.claim(id);
    }

    // ───────── a deal is settled once ─────────

    function test_settledDeal_cannotBeTouchedAgain() public {
        uint256 id = request();
        vm.prank(buyer);
        escrow.release(id);
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(Escrow.NotOpen.selector, id));
        escrow.release(id);
        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(Escrow.NotOpen.selector, id));
        escrow.refund(id);
        vm.warp(t0 + 8 days);
        vm.expectRevert(abi.encodeWithSelector(Escrow.NotOpen.selector, id));
        escrow.expire(id);
        assertEq(seller.balance, 99 ether);
    }

    function test_unknownDeal_reverts() public {
        vm.expectRevert(abi.encodeWithSelector(Escrow.NoSuchDeal.selector, 99));
        escrow.get(99);
        vm.expectRevert(abi.encodeWithSelector(Escrow.NoSuchDeal.selector, 99));
        escrow.expire(99);
    }

    function test_reenteringSeller_cannotSettleAnotherDealFromInsideAPayout() public {
        GreedySeller greedy = new GreedySeller(escrow);
        vm.prank(buyer);
        uint256 id = escrow.open{value: 100 ether}(address(greedy), REF, bytes32(0), 0, t0 + 1 days, t0 + 9 days);
        vm.prank(buyer);
        uint256 other = escrow.open{value: 50 ether}(address(greedy), REF, bytes32(0), 0, t0 + 1 days, t0 + 9 days);
        greedy.watch(id, other);
        vm.warp(t0 + 1 days);
        vm.expectRevert(abi.encodeWithSelector(Escrow.SendFailed.selector, address(greedy)));
        greedy.claim();
        assertEq(address(greedy).balance, 0, "calling back in during a payout undid the whole payout");
        assertEq(uint8(escrow.get(id).state), uint8(Escrow.State.Open));
        assertEq(uint8(escrow.get(other).state), uint8(Escrow.State.Open));
        assertEq(address(escrow).balance, 150 ether);
    }

    // ───────── E6: a party that refuses money ─────────

    function test_E6_buyerThatRefusesARefund_doesNotBlockIt_andCollectsLater() public {
        AwkwardBuyer awkward = new AwkwardBuyer(escrow);
        awkward.open{value: 10 ether}(seller, t0 + 1 days);
        vm.warp(t0 + 1 days);
        escrow.expire(awkward.deal());
        assertEq(uint8(escrow.get(awkward.deal()).state), uint8(Escrow.State.Refunded));
        assertEq(escrow.owed(address(awkward)), 10 ether, "the refund waits for the buyer");

        vm.prank(stranger);
        vm.expectRevert(Escrow.NothingOwed.selector);
        escrow.withdraw();

        awkward.accept();
        awkward.collect();
        assertEq(address(awkward).balance, 10 ether);
        assertEq(escrow.owed(address(awkward)), 0);
        assertSettled();
    }

    function test_E6_sellerThatRefusesPayment_payoutUndone_buyerStillRefundedAtExpiry() public {
        RefusingSeller refusing = new RefusingSeller();
        vm.prank(buyer);
        uint256 id = escrow.open{value: 100 ether}(address(refusing), REF, bytes32(0), 0, 0, t0 + 7 days);
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(Escrow.SendFailed.selector, address(refusing)));
        escrow.release(id);
        assertEq(uint8(escrow.get(id).state), uint8(Escrow.State.Open));
        assertEq(receipts.count(), 0);
        vm.warp(t0 + 7 days);
        escrow.expire(id);
        assertEq(buyer.balance, 1_000 ether);
    }

    // ───────── E5: nobody else can move escrow money ─────────

    function test_E5_noOtherWayOut() public {
        booking();
        (bool ok,) = address(escrow).call{value: 0}(abi.encodeWithSignature("sweep()"));
        assertFalse(ok);
        (ok,) = address(escrow).call{value: 0}(abi.encodeWithSignature("owner()"));
        assertFalse(ok);
        vm.deal(stranger, 1 ether);
        vm.prank(stranger);
        (ok,) = address(escrow).call{value: 1 ether}("");
        assertFalse(ok, "it takes money only through open()");
        assertEq(escrow.treasury(), treasury);
        assertEq(escrow.feeBps(), 100);
    }

    // ───────── every deal ends with the money in exactly one of two places ─────────

    function testFuzz_everyDealPaysOnlyBuyerOrSeller(uint96 amount, uint8 path, uint32 wait) public {
        amount = uint96(bound(amount, 1, 500 ether));
        path = uint8(bound(path, 0, 4));
        wait = uint32(bound(wait, 0, 40 days));
        vm.prank(buyer);
        uint256 id = escrow.open{value: amount}(seller, REF, bytes32(0), t0 + 1 days, t0 + 2 days, t0 + 30 days);
        vm.warp(t0 + wait);

        bool done;
        if (path == 0) {
            vm.prank(buyer);
            escrow.release(id);
            done = true;
        } else if (path == 1 && wait < 1 days) {
            vm.prank(buyer);
            escrow.cancel(id);
            done = true;
        } else if (path == 2) {
            vm.prank(seller);
            escrow.refund(id);
            done = true;
        } else if (path == 3 && wait >= 2 days && wait < 30 days) {
            vm.prank(seller);
            escrow.claim(id);
            done = true;
        } else if (path == 4 && wait >= 30 days) {
            escrow.expire(id);
            done = true;
        }
        if (!done) {
            assertEq(address(escrow).balance, amount, "an unsettled deal still holds all of its money");
            return;
        }
        assertEq(address(escrow).balance, 0);
        uint256 backToBuyer = buyer.balance - (1_000 ether - amount);
        assertEq(
            backToBuyer + seller.balance + treasury.balance,
            amount,
            "every wei went to the buyer, the seller or the fee"
        );
        assertTrue(backToBuyer == 0 || seller.balance == 0, "never split between the two");
        assertTrue(backToBuyer == amount || treasury.balance == uint256(amount) * 100 / 10_000);
    }
}
