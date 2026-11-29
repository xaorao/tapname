// SPDX-License-Identifier: MIT
pragma solidity 0.8.23;

import {Test} from "forge-std/Test.sol";

import {Campaigns} from "../src/Campaigns.sol";
import {Escrow} from "../src/Escrow.sol";
import {Receipts} from "../src/Receipts.sol";
import {Send} from "../src/Send.sol";
import {Streams} from "../src/Streams.sol";

/// @dev Accepts money by returning as large an answer as its gas allows. A caller that copies the answer back
///      runs out of gas doing so, whatever gas it was given.
contract Bomb {
    receive() external payable {
        uint256 g = gasleft() - 5000;
        uint256 w = _sqrt(512 * g) - 1536; // words such that the memory cost fits in g
        assembly {
            return(0, mul(w, 32))
        }
    }

    function _sqrt(uint256 x) private pure returns (uint256 y) {
        y = x;
        uint256 z = (x + 1) / 2;
        while (z < y) {
            y = z;
            z = (x / z + z) / 2;
        }
    }
}

/// @dev Burns every unit of gas it is given.
contract Burner {
    receive() external payable {
        while (true) {}
    }
}

/// @dev Records how much gas it was given when paid.
contract Meter {
    uint256 public seen;

    receive() external payable {
        seen = gasleft();
    }

    function openDeal(Escrow e, address seller, uint40 expiresAt) external payable returns (uint256) {
        return e.open{value: msg.value}(seller, bytes32(0), bytes32(0), 0, 0, expiresAt);
    }
}

/// @dev An ordinary smart account: does a little bookkeeping when paid, as a passkey account or a multisig does.
contract Ordinary {
    uint256 public got;

    receive() external payable {
        got += msg.value;
    }
}

/// @notice Someone who is owed money by a held payment must never be able to stop the other side getting theirs,
///         neither by refusing, nor by burning gas, nor by returning a huge answer. And whoever sends the
///         transaction must not be able to starve a receiver of gas to turn a delivery into a debt.
contract HostileTest is Test {
    Receipts internal receipts;
    Streams internal streams;
    Campaigns internal campaigns;
    Escrow internal escrow;
    address internal treasury = makeAddr("treasury");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");
    address internal bomb;
    address internal burner;

    /// @dev What the relayer gives a sponsored call. A hostile receiver must not make it fail within this.
    uint256 internal constant SPONSORED_GAS = 700_000;

    function setUp() public {
        receipts = new Receipts();
        streams = new Streams(receipts, treasury, 100);
        campaigns = new Campaigns(receipts, treasury, 100);
        escrow = new Escrow(receipts, treasury, 100);
        bomb = address(new Bomb());
        burner = address(new Burner());
        vm.deal(alice, 1000 ether);
        vm.deal(bob, 1000 ether);
        vm.deal(bomb, 1000 ether);
        vm.deal(burner, 1000 ether);
    }

    function _hostile() internal view returns (address[2] memory) {
        return [bomb, burner];
    }

    /// @dev What a receiver holds or is owed by `c`. A hostile receiver that still accepts money (the bomb) is simply
    ///      paid; one that never returns (the burner) finds its money waiting. Either way it is theirs and nobody else's.
    function _has(address who, address c) internal view returns (uint256) {
        return who.balance + Streams(c).owed(who); // `owed(address)` is the same on all three contracts
    }

    // ───────── streams ─────────

    function test_stream_hostileReceiver_cannotStopTheSenderStopping() public {
        for (uint256 i; i < 2; ++i) {
            address payee = _hostile()[i];
            vm.prank(alice);
            uint256 id = streams.open{value: 10 ether}(payee, 0, uint40(block.timestamp + 100 days), bytes32(0));
            vm.warp(block.timestamp + 1 days);
            uint256 before = alice.balance;
            uint256 heldBefore = _has(payee, address(streams));
            vm.prank(alice);
            streams.stop{gas: SPONSORED_GAS}(id);
            // the sender has the unearned 99 days back
            assertEq(alice.balance - before, 10 ether - uint256(10 ether) / 100, "unearned part returned");
            // and the receiver's earned day, less the fee, waits for them
            uint256 earned = uint256(10 ether) / 100;
            assertEq(_has(payee, address(streams)) - heldBefore, earned - earned / 100, "earned part is the receiver's");
        }
        assertGt(streams.owed(burner), 0, "what the burner would not take waits for it");
        assertEq(streams.owed(bomb), 0, "the bomb was simply paid");
        {
        }
    }

    function test_stream_hostileReceiver_cannotStopAClaim_orTheFee() public {
        vm.prank(alice);
        uint256 id = streams.open{value: 10 ether}(burner, 0, uint40(block.timestamp + 100), bytes32(0));
        vm.warp(block.timestamp + 100);
        streams.claim{gas: SPONSORED_GAS}(id);
        assertEq(streams.owed(burner), 9.9 ether);
        assertEq(treasury.balance, 0.1 ether);
        assertEq(address(streams).balance, 9.9 ether);
        // and it can collect only by actually accepting the money
        vm.prank(burner);
        vm.expectRevert(abi.encodeWithSelector(Streams.SendFailed.selector, burner));
        streams.withdraw();
    }

    function test_stream_ordinarySmartAccount_isPaidDirectly() public {
        Ordinary o = new Ordinary();
        vm.prank(alice);
        uint256 id = streams.open{value: 10 ether}(address(o), 0, uint40(block.timestamp + 100), bytes32(0));
        vm.warp(block.timestamp + 100);
        streams.claim(id);
        assertEq(o.got(), 9.9 ether);
        assertEq(streams.owed(address(o)), 0);
    }

    function test_stream_caller_cannotStarveTheReceiverOfGas() public {
        Ordinary o = new Ordinary();
        vm.prank(alice);
        uint256 id = streams.open{value: 10 ether}(address(o), 0, uint40(block.timestamp + 100), bytes32(0));
        vm.warp(block.timestamp + 100);
        // Any amount of gas either delivers the money or changes nothing. It never turns the delivery into a debt.
        uint256 worked;
        uint256 refused;
        bool sawNotEnoughGas;
        for (uint256 g = 60_000; g <= 500_000; g += 2_500) {
            uint256 snap = vm.snapshotState();
            (bool ok, bytes memory why) = address(streams).call{gas: g}(abi.encodeCall(Streams.claim, (id)));
            if (ok) {
                ++worked;
                assertEq(o.got(), 9.9 ether, "delivered");
                assertEq(streams.owed(address(o)), 0, "not turned into a debt");
            } else {
                ++refused;
                if (why.length == 4 && bytes4(why) == Send.NotEnoughGas.selector) sawNotEnoughGas = true;
            }
            vm.revertToState(snap);
        }
        assertGt(worked, 0);
        assertGt(refused, 0);
        assertTrue(sawNotEnoughGas, "too little gas is refused by name");
    }

    /// @dev The receiver's answer is never copied back, so paying a receiver that returns as much as it can costs
    ///      the caller no more than the gas the receiver itself was allowed.
    function test_send_aHugeAnswer_costsTheCallerNothingExtra() public {
        Ordinary o = new Ordinary();
        vm.startPrank(alice);
        uint256 plain = streams.open{value: 10 ether}(address(o), 0, uint40(block.timestamp + 100), bytes32(0));
        uint256 loud = streams.open{value: 10 ether}(bomb, 0, uint40(block.timestamp + 100), bytes32(0));
        vm.stopPrank();
        vm.warp(block.timestamp + 100);
        uint256 g = gasleft();
        streams.claim(plain);
        uint256 plainCost = g - gasleft();
        g = gasleft();
        streams.claim(loud);
        uint256 loudCost = g - gasleft();
        emit log_named_uint("claim to an ordinary account", plainCost);
        emit log_named_uint("claim to a receiver returning a huge answer", loudCost);
        assertLt(loudCost, plainCost + 40_000);
    }

    // ───────── campaigns ─────────

    function test_campaign_hostileCreator_cannotStopSettlement_andHostileBacker_cannotStopRefund() public {
        for (uint256 i; i < 2; ++i) {
            address bad = _hostile()[i];
            // a hostile creator: backers' pledges still settle, and the creator's money waits for them
            vm.prank(bad);
            uint256 won = campaigns.create(1 ether, uint40(block.timestamp + 1 days), bytes32(0));
            vm.prank(alice);
            campaigns.pledge{value: 2 ether}(won);
            // a hostile backer of a campaign that fails
            vm.prank(alice);
            uint256 lost = campaigns.create(100 ether, uint40(block.timestamp + 1 days), bytes32(0));
            vm.prank(bad);
            campaigns.pledge{value: 1 ether}(lost);
            vm.prank(bob);
            campaigns.pledge{value: 1 ether}(lost);

            vm.warp(block.timestamp + 1 days);
            uint256 held = _has(bad, address(campaigns));
            campaigns.settle{gas: SPONSORED_GAS}(won, alice);
            assertEq(_has(bad, address(campaigns)) - held, 1.98 ether);
            campaigns.refund{gas: SPONSORED_GAS}(lost, bad);
            assertEq(_has(bad, address(campaigns)) - held, 2.98 ether);
            uint256 before = bob.balance;
            campaigns.refund(lost, bob);
            assertEq(bob.balance - before, 1 ether, "an honest backer is refunded in full");
        }
    }

    // ───────── escrow ─────────

    function test_escrow_hostileBuyer_cannotStopARefundOrAnExpiry() public {
        for (uint256 i; i < 2; ++i) {
            address bad = _hostile()[i];
            vm.startPrank(bad);
            uint256 a = escrow.open{value: 1 ether}(bob, bytes32(0), bytes32(0), 0, 0, uint40(block.timestamp + 1 days));
            uint256 b = escrow.open{value: 1 ether}(bob, bytes32(0), bytes32(0), 0, 0, uint40(block.timestamp + 1 days));
            vm.stopPrank();
            uint256 held = _has(bad, address(escrow));
            vm.prank(bob);
            escrow.refund{gas: SPONSORED_GAS}(a);
            vm.warp(block.timestamp + 1 days);
            escrow.expire{gas: SPONSORED_GAS}(b);
            assertEq(_has(bad, address(escrow)) - held, 2 ether);
        }
    }

    function test_escrow_afterExpiry_onlyTheBuyerDecides() public {
        uint40 t0 = uint40(block.timestamp);
        vm.prank(alice);
        uint256 id = escrow.open{value: 1 ether}(bob, bytes32(0), bytes32(0), 0, t0 + 1 days, t0 + 5 days);

        // the seller's window is from the release time until the expiry
        vm.warp(t0 + 5 days - 1);
        uint256 snap = vm.snapshotState();
        vm.prank(bob);
        escrow.claim(id);
        assertEq(bob.balance, 1000 ether + 0.99 ether);
        vm.revertToState(snap);

        // at the expiry the seller can no longer take it; there is no race with the refund
        vm.warp(t0 + 5 days);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(Escrow.TooLateToClaim.selector, t0 + 5 days));
        escrow.claim(id);

        // the buyer may still choose to pay the seller
        snap = vm.snapshotState();
        vm.prank(alice);
        escrow.release(id);
        assertEq(bob.balance, 1000 ether + 0.99 ether);
        vm.revertToState(snap);

        // otherwise anyone sends it back to the buyer
        uint256 before = alice.balance;
        escrow.expire(id);
        assertEq(alice.balance - before, 1 ether);
    }

    function test_escrow_releaseTimeAlreadyPassed_isRefused() public {
        vm.warp(1_800_000_000);
        uint40 t0 = uint40(block.timestamp);
        vm.startPrank(alice);
        vm.expectRevert(Escrow.BadClocks.selector);
        escrow.open{value: 1 ether}(bob, bytes32(0), bytes32(0), 0, t0, t0 + 10 days);
        vm.expectRevert(Escrow.BadClocks.selector);
        escrow.open{value: 1 ether}(bob, bytes32(0), bytes32(0), 0, t0 - 1, t0 + 10 days);
        escrow.open{value: 1 ether}(bob, bytes32(0), bytes32(0), 0, t0 + 1, t0 + 10 days);
        vm.stopPrank();
    }

    /// @dev A buyer cannot leave the seller a window too short to be paid in.
    function test_escrow_claimWindow_cannotBeShorterThanThreeDays() public {
        uint40 t0 = uint40(block.timestamp);
        vm.startPrank(alice);
        vm.expectRevert(Escrow.BadClocks.selector);
        escrow.open{value: 1 ether}(bob, bytes32(0), bytes32(0), 0, t0 + 10, t0 + 11);
        vm.expectRevert(Escrow.BadClocks.selector);
        escrow.open{value: 1 ether}(bob, bytes32(0), bytes32(0), 0, t0 + 10, t0 + 10 + 3 days - 1);
        uint256 id = escrow.open{value: 1 ether}(bob, bytes32(0), bytes32(0), 0, t0 + 10, t0 + 10 + 3 days);
        // a deal only the buyer can release has no such window to protect
        escrow.open{value: 1 ether}(bob, bytes32(0), bytes32(0), 0, 0, t0 + 11);
        vm.stopPrank();
        assertEq(escrow.get(id).expiresAt - escrow.get(id).releaseAt, 3 days);
    }

    /// @dev Someone whose own address cannot take money can collect what they are owed somewhere else, and nobody
    ///      else can collect it for them.
    function test_owedMoney_canBeCollectedAtAnotherAddress_onlyByItsOwner() public {
        vm.prank(burner);
        uint256 id = escrow.open{value: 1 ether}(bob, bytes32(0), bytes32(0), 0, 0, uint40(block.timestamp + 1 days));
        vm.prank(bob);
        escrow.refund(id);
        assertEq(escrow.owed(burner), 1 ether);

        vm.prank(alice);
        vm.expectRevert(Escrow.NothingOwed.selector);
        escrow.withdrawTo(alice);
        vm.prank(burner);
        vm.expectRevert(abi.encodeWithSelector(Escrow.SendFailed.selector, burner));
        escrow.withdraw();
        vm.prank(burner);
        vm.expectRevert(abi.encodeWithSelector(Escrow.SendFailed.selector, address(0)));
        escrow.withdrawTo(address(0));

        address safe = makeAddr("somewhere safe");
        vm.prank(burner);
        escrow.withdrawTo(safe);
        assertEq(safe.balance, 1 ether);
        assertEq(escrow.owed(burner), 0);
        vm.prank(burner);
        vm.expectRevert(Escrow.NothingOwed.selector);
        escrow.withdrawTo(safe);
    }

    /// @dev Whatever gas the caller sends, a receiver that is paid at all was given its whole allowance. A refund is
    ///      the tightest case: the buyer is the last and only one paid, so nothing later in the call asks for more gas.
    function test_send_everyPaidReceiver_wasGivenItsFullAllowance() public {
        Meter m = new Meter();
        uint256 id = m.openDeal{value: 1 ether}(escrow, bob, uint40(block.timestamp + 1 days));
        uint256 paid;
        uint256 refused;
        for (uint256 g = 60_000; g <= 400_000; g += 997) {
            uint256 snap = vm.snapshotState();
            vm.prank(bob);
            (bool ok,) = address(escrow).call{gas: g}(abi.encodeCall(Escrow.refund, (id)));
            if (ok) {
                ++paid;
                assertGe(m.seen(), Send.GAS, "the receiver was given less than its allowance");
                assertEq(escrow.owed(address(m)), 0, "a delivery was turned into a debt");
                assertEq(address(m).balance, 1 ether);
            } else {
                ++refused;
            }
            vm.revertToState(snap);
        }
        assertGt(paid, 0);
        assertGt(refused, 0);
    }
}
