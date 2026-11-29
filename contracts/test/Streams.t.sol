// SPDX-License-Identifier: MIT
pragma solidity 0.8.23;

import {Base} from "./Base.sol";
import {Receipts} from "../src/Receipts.sol";
import {Streams} from "../src/Streams.sol";

/// @dev An address that refuses money until told otherwise. Used as a sender and as a receiver.
contract Picky {
    Streams internal immutable streams;
    bool public refuse = true;

    constructor(Streams s) {
        streams = s;
    }

    function open(address payee, uint40 end) external payable returns (uint256) {
        return streams.open{value: msg.value}(payee, 0, end, bytes32(0));
    }

    function stop(uint256 id) external {
        streams.stop(id);
    }

    function accept() external {
        refuse = false;
    }

    function collect() external {
        streams.withdraw();
    }

    receive() external payable {
        if (refuse) revert("no");
    }
}

/// @dev A receiver that, while being paid, calls back in to be paid again.
contract GreedyPayee {
    Streams internal immutable streams;
    uint256 public id;
    bool public reentryWorked;
    bool internal entered;

    constructor(Streams s) {
        streams = s;
    }

    function watch(uint256 id_) external {
        id = id_;
    }

    receive() external payable {
        if (entered) return;
        entered = true;
        try streams.claim(id) {
            reentryWorked = true;
        } catch {}
    }
}

/// @dev A sender that, while being refunded by a stop, calls back in to stop again.
contract GreedySender {
    Streams internal immutable streams;
    uint256 public id;
    bool public reentryWorked;

    constructor(Streams s) {
        streams = s;
    }

    function open(address payee, uint40 end) external payable {
        id = streams.open{value: msg.value}(payee, 0, end, bytes32(0));
    }

    function stop() external {
        streams.stop(id);
    }

    receive() external payable {
        try streams.stop(id) {
            reentryWorked = true;
        } catch {}
    }
}

contract StreamsTest is Base {
    bytes32 internal constant REF = keccak256("stream:retainer");
    Streams internal streams;
    address internal sender = makeAddr("sender");
    address internal payee = makeAddr("payee");
    address internal stranger = makeAddr("stranger");
    uint40 internal t0;

    function setUp() public override {
        super.setUp();
        streams = d.streams;
        vm.deal(sender, 100_000 ether);
        t0 = uint40(block.timestamp);
    }

    /// 1000 QIE over 100 days, starting now.
    function start() internal returns (uint256 id) {
        vm.prank(sender);
        id = streams.open{value: 1_000 ether}(payee, 0, t0 + 100 days, REF);
    }

    // ───────── opening ─────────

    function test_open_holdsTheWholeAmount_andNothingIsEarnedYet() public {
        uint256 id = start();
        Streams.Stream memory s = streams.get(id);
        assertEq(s.sender, sender);
        assertEq(s.payee, payee);
        assertEq(s.total, 1_000 ether);
        assertEq(s.paid, 0);
        assertEq(s.start, t0);
        assertEq(s.end, t0 + 100 days);
        assertFalse(s.stopped);
        assertEq(s.ref, REF);
        assertEq(address(streams).balance, 1_000 ether);
        assertEq(streams.earned(id), 0);
        assertEq(streams.claimable(id), 0);
        assertEq(receipts.count(), 0);
    }

    function test_open_rejectsNonsense() public {
        vm.startPrank(sender);
        vm.expectRevert(Streams.Zero.selector);
        streams.open{value: 0}(payee, 0, t0 + 1 days, REF);
        vm.expectRevert(Streams.BadPayee.selector);
        streams.open{value: 1 ether}(address(0), 0, t0 + 1 days, REF);
        vm.expectRevert(Streams.BadPayee.selector);
        streams.open{value: 1 ether}(sender, 0, t0 + 1 days, REF);
        vm.expectRevert(Streams.BadPayee.selector);
        streams.open{value: 1 ether}(address(streams), 0, t0 + 1 days, REF);
        vm.expectRevert(Streams.BadTimes.selector); // ends when it starts
        streams.open{value: 1 ether}(payee, 0, t0, REF);
        vm.expectRevert(Streams.BadTimes.selector); // starts in the past, so some would be earned at once
        streams.open{value: 1 ether}(payee, t0 - 1, t0 + 1 days, REF);
        vm.expectRevert(Streams.BadTimes.selector); // longer than 366 days
        streams.open{value: 1 ether}(payee, 0, t0 + 366 days + 1, REF);
        streams.open{value: 1 ether}(payee, 0, t0 + 366 days, REF); // exactly 366 days is allowed
        vm.stopPrank();
        vm.expectRevert(abi.encodeWithSelector(Streams.NoSuchStream.selector, 99));
        streams.get(99);
        vm.expectRevert(abi.encodeWithSelector(Streams.NoSuchStream.selector, 0));
        streams.claim(0);
    }

    function test_open_withALaterStart_earnsNothingUntilThen() public {
        vm.prank(sender);
        uint256 id = streams.open{value: 100 ether}(payee, t0 + 10 days, t0 + 20 days, REF);
        vm.warp(t0 + 10 days);
        assertEq(streams.earned(id), 0);
        vm.expectRevert(Streams.NothingToClaim.selector);
        streams.claim(id);
        vm.warp(t0 + 15 days);
        assertEq(streams.earned(id), 50 ether);
    }

    // ───────── earning and claiming ─────────

    function test_earning_isEvenOverTime_andCapsAtTheTotal() public {
        uint256 id = start();
        vm.warp(t0 + 1 days);
        assertEq(streams.earned(id), 10 ether);
        vm.warp(t0 + 25 days);
        assertEq(streams.earned(id), 250 ether);
        vm.warp(t0 + 100 days);
        assertEq(streams.earned(id), 1_000 ether);
        vm.warp(t0 + 500 days);
        assertEq(streams.earned(id), 1_000 ether, "nothing more is earned after the end");
    }

    function test_claim_paysTheReceiverWhatIsEarned_lessTheFee_withAReceipt() public {
        uint256 id = start();
        vm.warp(t0 + 25 days);
        vm.prank(stranger); // anyone may press the button; the money only goes to the receiver
        streams.claim(id);
        assertEq(payee.balance, 247.5 ether);
        assertEq(treasury.balance, 2.5 ether);
        assertEq(stranger.balance, 0);
        assertEq(streams.get(id).paid, 250 ether);
        Receipts.Receipt memory r = receipts.get(1);
        assertEq(r.source, address(streams));
        assertEq(r.payer, sender, "the receipt names the sender, not whoever pressed the button");
        assertEq(r.payee, payee);
        assertEq(r.amount, 250 ether);
        assertEq(r.fee, 2.5 ether);
        assertEq(r.ref, REF);
        assertEq(address(streams).balance, 750 ether);
    }

    function test_claim_twiceInTheSameSecond_paysOnce() public {
        uint256 id = start();
        vm.warp(t0 + 10 days);
        streams.claim(id);
        vm.expectRevert(Streams.NothingToClaim.selector);
        streams.claim(id);
        assertEq(payee.balance, 99 ether);
    }

    function test_claim_inPieces_addsUpToTheWhole_andNoMore() public {
        uint256 id = start();
        for (uint256 day = 7; day <= 105; day += 7) {
            vm.warp(t0 + day * 1 days);
            if (streams.claimable(id) > 0) streams.claim(id);
        }
        assertEq(payee.balance + treasury.balance, 1_000 ether);
        assertEq(address(streams).balance, 0);
        vm.warp(t0 + 400 days);
        vm.expectRevert(Streams.NothingToClaim.selector);
        streams.claim(id);
    }

    function test_theSenderCannotTakeBackWhatIsEarned_orAnythingAfterTheEnd() public {
        uint256 id = start();
        vm.warp(t0 + 100 days);
        vm.prank(sender);
        vm.expectRevert(abi.encodeWithSelector(Streams.AlreadyOver.selector, id));
        streams.stop(id);
        streams.claim(id);
        assertEq(payee.balance, 990 ether);
        assertEq(sender.balance, 99_000 ether);
    }

    // ───────── stopping ─────────

    function test_stop_paysTheReceiverWhatWasEarned_andReturnsTheRestWhole() public {
        uint256 id = start();
        vm.warp(t0 + 40 days);
        vm.prank(sender);
        streams.stop(id);
        assertEq(payee.balance, 396 ether, "400 earned, less 1%");
        assertEq(treasury.balance, 4 ether);
        assertEq(sender.balance, 99_000 ether + 600 ether, "the unearned 600 comes back with no fee");
        assertEq(address(streams).balance, 0);
        Streams.Stream memory s = streams.get(id);
        assertTrue(s.stopped);
        assertEq(s.total, 400 ether);
        assertEq(s.paid, 400 ether);
        assertEq(s.end, t0 + 40 days);
    }

    function test_stop_afterAnEarlierClaim_paysOnlyTheDifference() public {
        uint256 id = start();
        vm.warp(t0 + 10 days);
        streams.claim(id); // 100
        vm.warp(t0 + 30 days);
        vm.prank(sender);
        streams.stop(id); // 200 more earned, 700 back
        assertEq(payee.balance + treasury.balance, 300 ether);
        assertEq(sender.balance, 99_000 ether + 700 ether);
        assertEq(address(streams).balance, 0);
    }

    function test_stop_onlyTheSender_andOnlyOnce() public {
        uint256 id = start();
        vm.warp(t0 + 10 days);
        vm.prank(stranger);
        vm.expectRevert(Streams.NotSender.selector);
        streams.stop(id);
        vm.prank(payee);
        vm.expectRevert(Streams.NotSender.selector);
        streams.stop(id);
        vm.prank(sender);
        streams.stop(id);
        vm.prank(sender);
        vm.expectRevert(abi.encodeWithSelector(Streams.AlreadyOver.selector, id));
        streams.stop(id);
        assertEq(sender.balance, 99_000 ether + 900 ether, "a second stop cannot return money twice");
    }

    function test_afterAStop_nothingMoreIsEarnedOrClaimed() public {
        uint256 id = start();
        vm.warp(t0 + 10 days);
        vm.prank(sender);
        streams.stop(id);
        vm.warp(t0 + 90 days);
        assertEq(streams.earned(id), 100 ether);
        assertEq(streams.claimable(id), 0);
        vm.expectRevert(Streams.NothingToClaim.selector);
        streams.claim(id);
        assertEq(payee.balance, 99 ether);
    }

    function test_stop_beforeTheStart_returnsEverything() public {
        vm.prank(sender);
        uint256 id = streams.open{value: 100 ether}(payee, t0 + 10 days, t0 + 20 days, REF);
        vm.warp(t0 + 5 days);
        vm.prank(sender);
        streams.stop(id);
        assertEq(sender.balance, 100_000 ether);
        assertEq(payee.balance, 0);
        assertEq(receipts.count(), 0);
        assertEq(address(streams).balance, 0);
    }

    function test_streamsAreSeparate_oneCannotBeDrainedThroughAnother() public {
        uint256 a = start();
        vm.prank(sender);
        uint256 b = streams.open{value: 500 ether}(stranger, 0, t0 + 100 days, REF);
        vm.warp(t0 + 100 days);
        streams.claim(a);
        assertEq(address(streams).balance, 500 ether, "the other stream's money is untouched");
        vm.expectRevert(Streams.NothingToClaim.selector);
        streams.claim(a);
        streams.claim(b);
        assertEq(stranger.balance, 495 ether);
        assertEq(address(streams).balance, 0);
    }

    // ───────── awkward addresses and re-entry ─────────

    function test_receiverThatRefusesMoney_cannotBlockTheSendersRefund() public {
        Picky p = new Picky(streams);
        vm.prank(sender);
        uint256 id = streams.open{value: 1_000 ether}(address(p), 0, t0 + 100 days, REF);
        vm.warp(t0 + 40 days);
        vm.prank(sender);
        streams.stop(id);
        assertEq(sender.balance, 99_000 ether + 600 ether, "the sender is refunded even though the receiver refuses money");
        assertEq(streams.owed(address(p)), 396 ether);
        p.accept();
        p.collect();
        assertEq(address(p).balance, 396 ether);
        vm.expectRevert(Streams.NothingOwed.selector);
        p.collect();
        assertEq(address(streams).balance, 0);
    }

    function test_senderThatRefusesMoney_cannotBlockTheReceiver() public {
        Picky p = new Picky(streams);
        vm.deal(address(this), 1_000 ether);
        uint256 id = p.open{value: 1_000 ether}(payee, t0 + 100 days);
        vm.warp(t0 + 40 days);
        p.stop(id);
        assertEq(payee.balance, 396 ether, "the receiver is paid even though the sender refuses its refund");
        assertEq(streams.owed(address(p)), 600 ether);
        vm.prank(stranger);
        vm.expectRevert(Streams.NothingOwed.selector);
        streams.withdraw();
        p.accept();
        p.collect();
        assertEq(address(p).balance, 600 ether);
        assertEq(address(streams).balance, 0);
    }

    function test_reentry_receiverCannotBePaidTwice() public {
        GreedyPayee g = new GreedyPayee(streams);
        vm.prank(sender);
        uint256 id = streams.open{value: 1_000 ether}(address(g), 0, t0 + 100 days, REF);
        g.watch(id);
        vm.warp(t0 + 50 days);
        streams.claim(id);
        assertFalse(g.reentryWorked());
        assertEq(address(g).balance, 495 ether);
        assertEq(address(streams).balance, 500 ether);
    }

    function test_reentry_senderCannotBeRefundedTwice() public {
        GreedySender g = new GreedySender(streams);
        vm.deal(address(this), 1_000 ether);
        g.open{value: 1_000 ether}(payee, t0 + 100 days);
        vm.prank(sender);
        uint256 other = streams.open{value: 300 ether}(payee, 0, t0 + 100 days, REF);
        vm.warp(t0 + 40 days);
        g.stop();
        assertFalse(g.reentryWorked());
        assertEq(address(g).balance, 600 ether);
        assertEq(address(streams).balance, 300 ether, "the other stream's money is untouched");
        assertEq(streams.get(other).paid, 0);
    }

    function test_strayMoney_isRefused() public {
        vm.deal(stranger, 1 ether);
        vm.prank(stranger);
        (bool ok,) = address(streams).call{value: 1 ether}("");
        assertFalse(ok);
    }

    function test_config_rejectsNonsense() public {
        vm.expectRevert(Streams.BadConfig.selector);
        new Streams(Receipts(address(0xdead)), treasury, 100);
        vm.expectRevert(Streams.BadConfig.selector);
        new Streams(receipts, address(0), 100);
        vm.expectRevert(Streams.BadConfig.selector);
        new Streams(receipts, treasury, 1_001);
    }

    // ───────── the whole thing under random pressure ─────────

    /// Whatever the amount, the length, and the moments of claiming and stopping: every wei ends with the receiver,
    /// the treasury (at most 1% of what the receiver earned) or the sender, the receiver never gets more than was
    /// earned at that moment, and nothing stays behind.
    function testFuzz_everyWeiGoesToOneOfTheTwo(uint96 amount, uint32 length, uint32 claimAt, uint32 stopAt, bool doStop) public {
        uint256 total = bound(amount, 1, 50_000 ether);
        uint256 len = bound(length, 1, 366 days);
        uint256 senderBefore = sender.balance;
        vm.prank(sender);
        uint256 id = streams.open{value: total}(payee, 0, uint40(t0 + len), REF);

        uint256 c = bound(claimAt, 0, len + 10);
        vm.warp(t0 + c);
        uint256 earnedAtClaim = streams.earned(id);
        assertLe(earnedAtClaim, total);
        if (streams.claimable(id) > 0) streams.claim(id);
        assertEq(payee.balance + treasury.balance, earnedAtClaim);

        uint256 st = bound(stopAt, c, len + 20);
        vm.warp(t0 + st);
        if (doStop && st < len) {
            vm.prank(sender);
            streams.stop(id);
        } else {
            vm.warp(t0 + len);
            if (streams.claimable(id) > 0) streams.claim(id);
        }
        uint256 toReceiverSide = payee.balance + treasury.balance;
        assertLe(treasury.balance, toReceiverSide / 100);
        assertEq(toReceiverSide + (sender.balance - (senderBefore - total)), total, "every wei is accounted for");
        assertEq(address(streams).balance, 0, "nothing is left in the contract");
        if (!(doStop && st < len)) assertEq(toReceiverSide, total);
    }
}
