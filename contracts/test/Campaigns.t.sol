// SPDX-License-Identifier: MIT
pragma solidity 0.8.23;

import {Base} from "./Base.sol";
import {Campaigns} from "../src/Campaigns.sol";
import {Receipts} from "../src/Receipts.sol";

/// @dev An address that refuses money until told otherwise. Used as a creator and as a backer.
contract Refuser {
    Campaigns internal immutable campaigns;
    bool public refuse = true;

    constructor(Campaigns c) {
        campaigns = c;
    }

    function create(uint128 goal, uint40 endsAt) external returns (uint256) {
        return campaigns.create(goal, endsAt, bytes32(0));
    }

    function pledge(uint256 id) external payable {
        campaigns.pledge{value: msg.value}(id);
    }

    function accept() external {
        refuse = false;
    }

    function collect() external {
        campaigns.withdraw();
    }

    receive() external payable {
        if (refuse) revert("no");
    }
}

/// @dev A creator that, while being paid one pledge, calls back in to be paid another.
contract GreedyCreator {
    Campaigns internal immutable campaigns;
    uint256 public id;
    address public next;
    bool public reentryWorked;
    bool public refuse;

    constructor(Campaigns c) {
        campaigns = c;
    }

    function create(uint128 goal, uint40 endsAt) external {
        id = campaigns.create(goal, endsAt, bytes32(0));
    }

    function setRefuse(bool r) external {
        refuse = r;
    }

    function collect() external {
        campaigns.withdraw();
    }

    function aim(address backer) external {
        next = backer;
    }

    receive() external payable {
        if (refuse) revert("no");
        if (next == address(0)) return;
        address b = next;
        next = address(0);
        try campaigns.settle(id, b) {
            reentryWorked = true;
        } catch {}
    }
}

/// @dev A backer that, while being refunded, calls back in to be refunded again.
contract GreedyBacker {
    Campaigns internal immutable campaigns;
    uint256 public id;
    bool public reentryWorked;
    bool internal entered;

    constructor(Campaigns c) {
        campaigns = c;
    }

    function pledge(uint256 id_) external payable {
        id = id_;
        campaigns.pledge{value: msg.value}(id_);
    }

    receive() external payable {
        if (entered) return;
        entered = true;
        try campaigns.refund(id, address(this)) {
            reentryWorked = true;
        } catch {}
    }
}

contract CampaignsTest is Base {
    bytes32 internal constant REF = keccak256("campaign:zine");
    Campaigns internal campaigns;
    address internal creator = makeAddr("creator");
    address internal ann = makeAddr("ann");
    address internal bob = makeAddr("bob");
    address internal stranger = makeAddr("stranger");
    uint40 internal t0;
    uint40 internal end;

    function setUp() public override {
        super.setUp();
        campaigns = d.campaigns;
        vm.deal(ann, 10_000 ether);
        vm.deal(bob, 10_000 ether);
        t0 = uint40(block.timestamp);
        end = t0 + 30 days;
    }

    /// A campaign for 1000 QIE that ends in 30 days.
    function start() internal returns (uint256 id) {
        vm.prank(creator);
        id = campaigns.create(1_000 ether, end, REF);
    }

    function pledgeAs(address who, uint256 id, uint256 amount) internal {
        vm.prank(who);
        campaigns.pledge{value: amount}(id);
    }

    // ───────── creating ─────────

    function test_create_recordsTheGoalAndEnd_andHoldsNothing() public {
        uint256 id = start();
        Campaigns.Campaign memory c = campaigns.get(id);
        assertEq(c.creator, creator);
        assertEq(c.goal, 1_000 ether);
        assertEq(c.endsAt, end);
        assertEq(c.raised, 0);
        assertEq(c.backers, 0);
        assertEq(c.ref, REF);
        assertFalse(c.cancelled);
        assertEq(uint8(campaigns.outcome(id)), uint8(Campaigns.Outcome.Funding));
        assertEq(address(campaigns).balance, 0);
    }

    function test_create_rejectsNonsense() public {
        vm.startPrank(creator);
        vm.expectRevert(Campaigns.Zero.selector);
        campaigns.create(0, end, REF);
        vm.expectRevert(Campaigns.BadEnd.selector); // already over
        campaigns.create(1 ether, t0, REF);
        vm.expectRevert(Campaigns.BadEnd.selector); // longer than 90 days
        campaigns.create(1 ether, t0 + 90 days + 1, REF);
        campaigns.create(1 ether, t0 + 90 days, REF); // exactly 90 days is allowed
        vm.stopPrank();
        vm.expectRevert(abi.encodeWithSelector(Campaigns.NoSuchCampaign.selector, 99));
        campaigns.get(99);
        vm.expectRevert(abi.encodeWithSelector(Campaigns.NoSuchCampaign.selector, 0));
        campaigns.pledge{value: 1 ether}(0);
    }

    // ───────── pledging ─────────

    function test_pledge_isHeld_countsBackersOnce_andWritesNoReceiptYet() public {
        uint256 id = start();
        pledgeAs(ann, id, 300 ether);
        pledgeAs(ann, id, 100 ether);
        pledgeAs(bob, id, 50 ether);
        Campaigns.Campaign memory c = campaigns.get(id);
        assertEq(c.raised, 450 ether);
        assertEq(c.backers, 2, "a backer who pledges twice is one backer");
        assertEq(campaigns.pledged(id, ann), 400 ether);
        assertEq(address(campaigns).balance, 450 ether);
        assertEq(creator.balance, 0, "the creator has nothing until the campaign succeeds");
        assertEq(receipts.count(), 0, "a pledge is not a payment yet");
    }

    function test_pledge_refusedWhenZero_afterTheEnd_afterCancel_orByTheCreator() public {
        uint256 id = start();
        vm.prank(ann);
        vm.expectRevert(Campaigns.Zero.selector);
        campaigns.pledge{value: 0}(id);

        vm.deal(creator, 10 ether);
        vm.prank(creator);
        vm.expectRevert(Campaigns.OwnCampaign.selector);
        campaigns.pledge{value: 1 ether}(id);

        vm.warp(end);
        vm.prank(ann);
        vm.expectRevert(abi.encodeWithSelector(Campaigns.Closed.selector, id));
        campaigns.pledge{value: 1 ether}(id);

        uint256 other = _startEndingAt(uint40(block.timestamp) + 1 days);
        vm.prank(creator);
        campaigns.cancel(other);
        vm.prank(ann);
        vm.expectRevert(abi.encodeWithSelector(Campaigns.Closed.selector, other));
        campaigns.pledge{value: 1 ether}(other);
        assertEq(address(campaigns).balance, 0);
    }

    function _startEndingAt(uint40 endsAt) internal returns (uint256 id) {
        vm.prank(creator);
        id = campaigns.create(1_000 ether, endsAt, REF);
    }

    function test_pledge_cannotOverflowTheTotal() public {
        vm.prank(creator);
        uint256 id = campaigns.create(type(uint128).max, end, REF);
        vm.deal(ann, type(uint128).max);
        pledgeAs(ann, id, type(uint128).max - 1);
        vm.prank(bob);
        vm.expectRevert(Campaigns.TooMuch.selector);
        campaigns.pledge{value: 2}(id);
    }

    // ───────── G6: nobody takes the money before the end, or without reaching the goal ─────────

    function test_G6_nobodyCanSettleBeforeTheEnd_evenWhenTheGoalIsReached() public {
        uint256 id = start();
        pledgeAs(ann, id, 1_000 ether);
        address[] memory list = new address[](1);
        list[0] = ann;
        for (uint256 i; i < 3; ++i) {
            vm.startPrank([creator, ann, stranger][i]);
            vm.expectRevert(abi.encodeWithSelector(Campaigns.NotSucceeded.selector, id));
            campaigns.settle(id, ann);
            vm.expectRevert(abi.encodeWithSelector(Campaigns.NotSucceeded.selector, id));
            campaigns.settleMany(id, list);
            vm.stopPrank();
        }
        vm.warp(end - 1);
        vm.expectRevert(abi.encodeWithSelector(Campaigns.NotSucceeded.selector, id));
        campaigns.settle(id, ann);
        assertEq(creator.balance, 0);
        assertEq(address(campaigns).balance, 1_000 ether);
    }

    function test_G6_aBackerCannotPullOutBeforeTheEnd() public {
        uint256 id = start();
        pledgeAs(ann, id, 500 ether);
        vm.prank(ann);
        vm.expectRevert(abi.encodeWithSelector(Campaigns.NotFailed.selector, id));
        campaigns.refund(id, ann);
        assertEq(campaigns.pledged(id, ann), 500 ether);
    }

    function test_G6_goalMissedByOneWei_creatorGetsNothing_everyBackerIsRefundedInFull() public {
        uint256 id = start();
        pledgeAs(ann, id, 600 ether);
        pledgeAs(bob, id, 400 ether - 1);
        vm.warp(end);
        assertEq(uint8(campaigns.outcome(id)), uint8(Campaigns.Outcome.Failed));

        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(Campaigns.NotSucceeded.selector, id));
        campaigns.settle(id, ann);

        uint256 annBefore = ann.balance;
        uint256 bobBefore = bob.balance;
        vm.prank(stranger); // anyone can send a backer's money back; it only ever goes to the backer
        campaigns.refund(id, ann);
        campaigns.refund(id, bob);
        assertEq(ann.balance - annBefore, 600 ether, "refunds are whole: no fee");
        assertEq(bob.balance - bobBefore, 400 ether - 1);
        assertEq(stranger.balance, 0);
        assertEq(creator.balance, 0);
        assertEq(treasury.balance, 0);
        assertEq(address(campaigns).balance, 0);
        assertEq(receipts.count(), 0, "a refunded pledge leaves no receipt");
    }

    function test_G6_goalReachedExactly_eachPledgeGoesToTheCreator_withAReceiptPerBacker() public {
        uint256 id = start();
        pledgeAs(ann, id, 600 ether);
        pledgeAs(bob, id, 400 ether);
        vm.warp(end);
        assertEq(uint8(campaigns.outcome(id)), uint8(Campaigns.Outcome.Succeeded));

        vm.prank(stranger); // anyone can move a pledge on; it only ever goes to the creator
        campaigns.settle(id, ann);
        assertEq(creator.balance, 594 ether);
        assertEq(treasury.balance, 6 ether);
        Receipts.Receipt memory r = receipts.get(1);
        assertEq(r.source, address(campaigns));
        assertEq(r.payer, ann, "the receipt names the backer, not whoever pressed the button");
        assertEq(r.payee, creator);
        assertEq(r.amount, 600 ether);
        assertEq(r.fee, 6 ether);
        assertEq(r.ref, REF);

        address[] memory list = new address[](3);
        (list[0], list[1], list[2]) = (ann, bob, stranger); // one already settled, one never pledged
        campaigns.settleMany(id, list);
        assertEq(creator.balance, 990 ether);
        assertEq(treasury.balance, 10 ether);
        assertEq(receipts.count(), 2);
        assertEq(stranger.balance, 0);
        assertEq(address(campaigns).balance, 0);
    }

    function test_G6_aFundedCampaignCannotBeRefunded() public {
        uint256 id = start();
        pledgeAs(ann, id, 1_000 ether);
        vm.warp(end);
        vm.prank(ann);
        vm.expectRevert(abi.encodeWithSelector(Campaigns.NotFailed.selector, id));
        campaigns.refund(id, ann);
        assertEq(campaigns.pledged(id, ann), 1_000 ether);
    }

    function test_G6_aPledgeIsPaidOutOnlyOnce() public {
        uint256 id = start();
        pledgeAs(ann, id, 1_000 ether);
        pledgeAs(bob, id, 500 ether);
        vm.warp(end);
        campaigns.settle(id, ann);
        vm.expectRevert(Campaigns.NothingPledged.selector);
        campaigns.settle(id, ann);
        assertEq(creator.balance, 990 ether, "bob's pledge is untouched by settling ann twice");
        assertEq(address(campaigns).balance, 500 ether);

        uint256 failed = _startEndingAt(uint40(block.timestamp) + 1 days);
        pledgeAs(ann, failed, 10 ether);
        pledgeAs(bob, failed, 20 ether);
        vm.warp(block.timestamp + 1 days);
        campaigns.refund(failed, ann);
        vm.expectRevert(Campaigns.NothingPledged.selector);
        campaigns.refund(failed, ann);
        vm.expectRevert(Campaigns.NothingPledged.selector);
        campaigns.refund(failed, stranger);
        assertEq(address(campaigns).balance, 520 ether, "bob's two pledges remain");
    }

    function test_G6_pledgesOfOneCampaignCannotBeTakenThroughAnother() public {
        uint256 funded = start();
        uint256 poor = start();
        pledgeAs(ann, funded, 1_000 ether);
        pledgeAs(bob, poor, 700 ether);
        vm.warp(end);
        vm.expectRevert(abi.encodeWithSelector(Campaigns.NotSucceeded.selector, poor));
        campaigns.settle(poor, bob);
        vm.expectRevert(Campaigns.NothingPledged.selector);
        campaigns.settle(funded, bob); // bob pledged to the other one
        campaigns.settle(funded, ann);
        campaigns.refund(poor, bob);
        assertEq(creator.balance, 990 ether);
        assertEq(bob.balance, 10_000 ether);
        assertEq(address(campaigns).balance, 0);
    }

    function test_overfunding_isAllowedUntilTheEnd_andAllOfItSettles() public {
        uint256 id = start();
        pledgeAs(ann, id, 1_000 ether);
        pledgeAs(bob, id, 2_000 ether);
        vm.warp(end);
        campaigns.settle(id, ann);
        campaigns.settle(id, bob);
        assertEq(creator.balance, 2_970 ether);
        assertEq(address(campaigns).balance, 0);
    }

    // ───────── cancelling ─────────

    function test_cancel_onlyTheCreator_onlyBeforeTheEnd_andOnlyOnce() public {
        uint256 id = start();
        pledgeAs(ann, id, 1_000 ether);
        vm.prank(stranger);
        vm.expectRevert(Campaigns.NotCreator.selector);
        campaigns.cancel(id);
        vm.prank(ann);
        vm.expectRevert(Campaigns.NotCreator.selector);
        campaigns.cancel(id);

        vm.prank(creator);
        campaigns.cancel(id);
        assertEq(uint8(campaigns.outcome(id)), uint8(Campaigns.Outcome.Failed));
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(Campaigns.Closed.selector, id));
        campaigns.cancel(id);

        // a cancelled campaign stays failed after its end time, even though the goal was reached
        vm.warp(end + 1);
        vm.expectRevert(abi.encodeWithSelector(Campaigns.NotSucceeded.selector, id));
        campaigns.settle(id, ann);
        campaigns.refund(id, ann);
        assertEq(ann.balance, 10_000 ether);
        assertEq(creator.balance, 0);
    }

    function test_cancel_afterTheEnd_isRefused_soAFundedCampaignCannotBeUndone() public {
        uint256 id = start();
        pledgeAs(ann, id, 1_000 ether);
        vm.warp(end);
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(Campaigns.Closed.selector, id));
        campaigns.cancel(id);
        campaigns.settle(id, ann);
        assertEq(creator.balance, 990 ether);
    }

    // ───────── awkward addresses and re-entry ─────────

    function test_creatorThatRefusesMoney_cannotBlockSettlement_andCollectsLater() public {
        Refuser r = new Refuser(campaigns);
        uint256 id = r.create(100 ether, end);
        pledgeAs(ann, id, 100 ether);
        vm.warp(end);
        campaigns.settle(id, ann);
        assertEq(campaigns.owed(address(r)), 99 ether);
        assertEq(treasury.balance, 1 ether);
        assertEq(campaigns.pledged(id, ann), 0);

        vm.expectRevert(abi.encodeWithSelector(Campaigns.SendFailed.selector, address(r)));
        r.collect();
        r.accept();
        r.collect();
        assertEq(address(r).balance, 99 ether);
        assertEq(campaigns.owed(address(r)), 0);
        vm.expectRevert(Campaigns.NothingOwed.selector);
        r.collect();
        assertEq(address(campaigns).balance, 0);
    }

    function test_backerThatRefusesMoney_cannotBlockOtherRefunds_andCollectsLater() public {
        uint256 id = start();
        Refuser r = new Refuser(campaigns);
        r.pledge{value: 40 ether}(id);
        pledgeAs(ann, id, 60 ether);
        vm.warp(end);
        campaigns.refund(id, address(r));
        campaigns.refund(id, ann);
        assertEq(ann.balance, 10_000 ether);
        assertEq(campaigns.owed(address(r)), 40 ether);
        r.accept();
        r.collect();
        assertEq(address(r).balance, 40 ether);
        assertEq(address(campaigns).balance, 0);
    }

    function test_whatIsOwedToOneAddress_cannotBeCollectedByAnother() public {
        Refuser r = new Refuser(campaigns);
        uint256 id = r.create(100 ether, end);
        pledgeAs(ann, id, 100 ether);
        vm.warp(end);
        campaigns.settle(id, ann);
        vm.prank(stranger);
        vm.expectRevert(Campaigns.NothingOwed.selector);
        campaigns.withdraw();
        assertEq(campaigns.owed(address(r)), 99 ether);
    }

    /// @dev Collecting owed money is the one payment made with all the gas, so it is the one moment a creator
    ///      could call back in with enough gas to do anything. The guard is what refuses it.
    function test_reentry_creatorCannotSettleWhileCollectingWhatIsOwed() public {
        GreedyCreator g = new GreedyCreator(campaigns);
        g.create(100 ether, end);
        uint256 id = g.id();
        pledgeAs(ann, id, 100 ether);
        pledgeAs(bob, id, 100 ether);
        vm.warp(end);
        g.setRefuse(true);
        campaigns.settle(id, ann);
        assertEq(campaigns.owed(address(g)), 99 ether);
        g.setRefuse(false);
        g.aim(bob);
        g.collect();
        assertFalse(g.reentryWorked(), "the call back in must be refused");
        assertEq(address(g).balance, 99 ether);
        assertEq(campaigns.pledged(id, bob), 100 ether, "bob's pledge is still to be settled, once");
        campaigns.settle(id, bob);
        assertEq(address(g).balance, 198 ether);
        assertEq(address(campaigns).balance, 0);
    }

    function test_reentry_creatorCannotSettleASecondPledgeWhileBeingPaid() public {
        GreedyCreator g = new GreedyCreator(campaigns);
        g.create(100 ether, end);
        uint256 id = g.id();
        pledgeAs(ann, id, 100 ether);
        pledgeAs(bob, id, 100 ether);
        vm.warp(end);
        g.aim(bob);
        campaigns.settle(id, ann);
        assertFalse(g.reentryWorked(), "the call back in must be refused");
        assertEq(campaigns.pledged(id, bob), 100 ether, "bob's pledge is still to be settled, once");
        campaigns.settle(id, bob);
        assertEq(address(g).balance, 198 ether);
        assertEq(address(campaigns).balance, 0);
    }

    function test_reentry_backerCannotBeRefundedTwice() public {
        uint256 id = start();
        GreedyBacker g = new GreedyBacker(campaigns);
        g.pledge{value: 50 ether}(id);
        pledgeAs(ann, id, 50 ether);
        vm.warp(end);
        campaigns.refund(id, address(g));
        assertFalse(g.reentryWorked());
        assertEq(address(g).balance, 50 ether);
        assertEq(address(campaigns).balance, 50 ether, "ann's pledge is still there");
    }

    function test_strayMoney_isRefused() public {
        vm.deal(stranger, 1 ether);
        vm.prank(stranger);
        (bool ok,) = address(campaigns).call{value: 1 ether}("");
        assertFalse(ok, "the contract takes money only as a pledge");
    }

    function test_config_rejectsNonsense() public {
        vm.expectRevert(Campaigns.BadConfig.selector);
        new Campaigns(Receipts(address(0xdead)), treasury, 100);
        vm.expectRevert(Campaigns.BadConfig.selector);
        new Campaigns(receipts, address(0), 100);
        vm.expectRevert(Campaigns.BadConfig.selector);
        new Campaigns(receipts, treasury, 1_001);
        assertEq(campaigns.feeBps(), 100);
        assertEq(campaigns.treasury(), treasury);
    }

    // ───────── the whole thing under random pressure ─────────

    /// Whatever backers do, a campaign pays out exactly what was pledged: all of it to the creator and our cut
    /// if it succeeded, all of it back to the backers if it failed, and nothing is left behind.
    function testFuzz_everyWeiPledgedIsPaidOutExactlyOnce(uint96[5] memory amounts, uint96 goal, bool cancelIt) public {
        goal = uint96(bound(goal, 1, 5_000 ether));
        vm.prank(creator);
        uint256 id = campaigns.create(goal, end, REF);
        address[] memory backers = new address[](5);
        uint256 total;
        for (uint256 i; i < 5; ++i) {
            backers[i] = address(uint160(0xB0B0 + i));
            uint256 a = bound(amounts[i], 0, 2_000 ether);
            if (a == 0) continue;
            vm.deal(backers[i], a);
            vm.prank(backers[i]);
            campaigns.pledge{value: a}(id);
            total += a;
        }
        assertEq(address(campaigns).balance, total);
        if (cancelIt) {
            vm.prank(creator);
            campaigns.cancel(id);
        }
        vm.warp(end);

        bool succeeded = !cancelIt && total >= goal;
        assertEq(uint8(campaigns.outcome(id)), uint8(succeeded ? Campaigns.Outcome.Succeeded : Campaigns.Outcome.Failed));
        if (succeeded) {
            campaigns.settleMany(id, backers);
            assertEq(creator.balance + treasury.balance, total);
            assertLe(treasury.balance, total / 100);
            for (uint256 i; i < 5; ++i) assertEq(backers[i].balance, 0);
        } else {
            uint256 back;
            for (uint256 i; i < 5; ++i) {
                if (campaigns.pledged(id, backers[i]) > 0) campaigns.refund(id, backers[i]);
                back += backers[i].balance;
            }
            assertEq(back, total);
            assertEq(creator.balance, 0);
            assertEq(treasury.balance, 0);
        }
        assertEq(address(campaigns).balance, 0, "nothing is left in the contract");
    }
}
