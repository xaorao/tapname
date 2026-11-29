// SPDX-License-Identifier: MIT
pragma solidity 0.8.23;

import {ReentrancyGuard} from "openzeppelin-contracts/contracts/utils/ReentrancyGuard.sol";

import {Receipts} from "./Receipts.sol";
import {Send} from "./Send.sol";

/// @title Campaigns
/// @notice All-or-nothing funding. Backers pledge toward a goal with an end time. If the goal is reached by then,
///         each pledge goes to the creator; if not, each pledge goes back to the backer who made it. A pledge can
///         only ever reach one of those two people. Nobody decides the outcome: the total and the clock do.
/// @dev No owner, no pause, no upgrade. Native QIE only. Money leaves one pledge at a time, so no call ever loops
///      over a list that someone else can make long.
///
///      Who can do what:
///        anyone   create()                a campaign with a goal and an end time
///        anyone   pledge()                until the end time, while the campaign is open
///        creator  cancel()                before the end time: every pledge becomes refundable
///        anyone   settle(), settleMany()  after the end time, if the goal was reached: pays the creator
///        anyone   refund()                after the end time if the goal was missed, or after a cancel: pays the backer
contract Campaigns is ReentrancyGuard {
    enum Outcome {
        Funding, // still open and before its end time
        Succeeded, // the end time has passed and the goal was reached
        Failed // the end time has passed and the goal was missed, or the creator cancelled
    }

    struct Campaign {
        address creator;
        bool cancelled;
        uint40 endsAt;
        uint128 goal;
        uint128 raised; // total ever pledged; it does not go down when pledges are settled or refunded
        uint32 backers;
        bytes32 ref; // what the campaign is for
    }

    uint256 public constant BPS = 10_000;
    /// @notice A campaign cannot run longer than this.
    uint256 public constant MAX_LENGTH = 90 days;

    Receipts public immutable receipts;
    /// @notice Receives the product's cut of pledges that reach a creator. Fixed forever.
    address public immutable treasury;
    /// @notice The product's cut in basis points. Refunds are never charged. Fixed forever.
    uint256 public immutable feeBps;

    /// @notice Total campaigns created. Campaign ids start at 1.
    uint256 public count;
    mapping(uint256 id => Campaign) private _campaigns;

    /// @notice What a backer has pledged to a campaign and not yet had settled or refunded.
    mapping(uint256 id => mapping(address backer => uint256)) public pledged;

    /// @notice Money that could not be delivered to its owner and waits for them to collect it.
    mapping(address => uint256) public owed;

    event Created(uint256 indexed id, address indexed creator, uint256 goal, uint40 endsAt, bytes32 ref);
    event Pledged(uint256 indexed id, address indexed backer, uint256 amount, uint256 raised);
    event Cancelled(uint256 indexed id);
    event Settled(uint256 indexed id, address indexed backer, uint256 toCreator, uint256 fee, uint256 receiptId);
    event Refunded(uint256 indexed id, address indexed backer, uint256 amount);
    event Owed(address indexed to, uint256 amount);
    event Withdrawn(address indexed to, uint256 amount);

    error BadConfig();
    error Zero();
    error BadEnd();
    error NoSuchCampaign(uint256 id);
    error Closed(uint256 id);
    error NotCreator();
    error OwnCampaign();
    error TooMuch();
    error NotSucceeded(uint256 id);
    error NotFailed(uint256 id);
    error NothingPledged();
    error SendFailed(address to);
    error NothingOwed();

    constructor(Receipts receipts_, address treasury_, uint256 feeBps_) {
        if (address(receipts_).code.length == 0 || treasury_ == address(0) || feeBps_ > 1_000) revert BadConfig();
        receipts = receipts_;
        treasury = treasury_;
        feeBps = feeBps_;
    }

    // ───────────────────────────── creating and pledging ─────────────────────────────

    /// @notice Start a campaign for the caller. `endsAt` must be in the future and at most 90 days away.
    function create(uint128 goal, uint40 endsAt, bytes32 ref) external returns (uint256 id) {
        if (goal == 0) revert Zero();
        if (endsAt <= block.timestamp || endsAt > block.timestamp + MAX_LENGTH) revert BadEnd();
        id = ++count;
        _campaigns[id] =
            Campaign({creator: msg.sender, cancelled: false, endsAt: endsAt, goal: goal, raised: 0, backers: 0, ref: ref});
        emit Created(id, msg.sender, goal, endsAt, ref);
    }

    /// @notice Pledge `msg.value` to a campaign. It stays here until the campaign ends, then goes to the creator
    ///         if the goal was reached, or back to the caller if it was not.
    function pledge(uint256 id) external payable nonReentrant {
        Campaign storage c = _get(id);
        if (msg.value == 0) revert Zero();
        if (c.cancelled || block.timestamp >= c.endsAt) revert Closed(id);
        if (msg.sender == c.creator) revert OwnCampaign();
        uint256 raised = uint256(c.raised) + msg.value;
        if (raised > type(uint128).max) revert TooMuch();

        if (pledged[id][msg.sender] == 0) ++c.backers;
        pledged[id][msg.sender] += msg.value;
        c.raised = uint128(raised);
        emit Pledged(id, msg.sender, msg.value, raised);
    }

    /// @notice The creator gives up before the end time. Every pledge can then be refunded.
    function cancel(uint256 id) external {
        Campaign storage c = _get(id);
        if (msg.sender != c.creator) revert NotCreator();
        if (c.cancelled || block.timestamp >= c.endsAt) revert Closed(id);
        c.cancelled = true;
        emit Cancelled(id);
    }

    // ───────────────────────────── after the end ─────────────────────────────

    /// @notice Send one backer's pledge to the creator of a campaign that reached its goal. Anyone may call this.
    function settle(uint256 id, address backer) external nonReentrant {
        Campaign storage c = _get(id);
        if (_outcome(c) != Outcome.Succeeded) revert NotSucceeded(id);
        if (!_settle(id, c, backer)) revert NothingPledged();
    }

    /// @notice Settle several backers at once. Backers with nothing left to settle are skipped.
    function settleMany(uint256 id, address[] calldata backers) external nonReentrant {
        Campaign storage c = _get(id);
        if (_outcome(c) != Outcome.Succeeded) revert NotSucceeded(id);
        for (uint256 i; i < backers.length; ++i) {
            _settle(id, c, backers[i]);
        }
    }

    /// @notice Send one backer's pledge back to them, for a campaign that missed its goal or was cancelled.
    ///         Anyone may call this; nobody's permission is needed.
    function refund(uint256 id, address backer) external nonReentrant {
        Campaign storage c = _get(id);
        if (_outcome(c) != Outcome.Failed) revert NotFailed(id);
        uint256 amount = pledged[id][backer];
        if (amount == 0) revert NothingPledged();
        pledged[id][backer] = 0;
        emit Refunded(id, backer, amount);
        _sendOrOwe(backer, amount);
    }

    /// @notice Collect money that could not be delivered earlier.
    function withdraw() external {
        withdrawTo(msg.sender);
    }

    /// @notice Collect the caller's undelivered money at another address, for a caller that cannot receive money
    ///         itself. Only the caller's own money moves, and only where the caller says.
    function withdrawTo(address to) public nonReentrant {
        uint256 amount = owed[msg.sender];
        if (amount == 0) revert NothingOwed();
        if (to == address(0) || to == address(this)) revert SendFailed(to);
        owed[msg.sender] = 0;
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert SendFailed(to);
        emit Withdrawn(msg.sender, amount);
    }

    // ───────────────────────────── views ─────────────────────────────

    function get(uint256 id) external view returns (Campaign memory) {
        return _get(id);
    }

    function outcome(uint256 id) external view returns (Outcome) {
        return _outcome(_get(id));
    }

    // ───────────────────────────── internals ─────────────────────────────

    function _get(uint256 id) private view returns (Campaign storage c) {
        c = _campaigns[id];
        if (c.creator == address(0)) revert NoSuchCampaign(id);
    }

    function _outcome(Campaign storage c) private view returns (Outcome) {
        if (c.cancelled) return Outcome.Failed;
        if (block.timestamp < c.endsAt) return Outcome.Funding;
        return c.raised >= c.goal ? Outcome.Succeeded : Outcome.Failed;
    }

    /// @dev Neither the creator nor the treasury can block a settlement: money they refuse waits in `owed`.
    function _settle(uint256 id, Campaign storage c, address backer) private returns (bool) {
        uint256 amount = pledged[id][backer];
        if (amount == 0) return false;
        pledged[id][backer] = 0;
        uint256 fee = amount * feeBps / BPS;
        uint256 receiptId = receipts.record(backer, c.creator, address(0), amount, fee, c.ref, bytes32(0));
        emit Settled(id, backer, amount - fee, fee, receiptId);
        _sendOrOwe(c.creator, amount - fee);
        if (fee > 0) _sendOrOwe(treasury, fee);
        return true;
    }

    function _sendOrOwe(address to, uint256 amount) private {
        if (!Send.tryNative(to, amount)) {
            owed[to] += amount;
            emit Owed(to, amount);
        }
    }
}
