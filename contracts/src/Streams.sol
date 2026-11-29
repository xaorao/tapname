// SPDX-License-Identifier: MIT
pragma solidity 0.8.23;

import {ReentrancyGuard} from "openzeppelin-contracts/contracts/utils/ReentrancyGuard.sol";

import {Receipts} from "./Receipts.sol";
import {Send} from "./Send.sol";

/// @title Streams
/// @notice Pay someone over time. The sender pays the whole amount in; it is earned evenly, second by second,
///         between a start and an end time. The receiver can take what has been earned at any moment. The sender
///         can stop the stream: what has been earned goes to the receiver and the rest comes back.
///         A stream's money can only ever reach its receiver or its sender.
/// @dev No owner, no pause, no upgrade. Native QIE only.
///
///      Who can do what:
///        anyone  open()    a stream to a receiver, with the whole amount
///        anyone  claim()   at any time: pays the receiver what has been earned and not yet paid
///        sender  stop()    before the end: pays the receiver what has been earned, returns the rest to the sender
contract Streams is ReentrancyGuard {
    struct Stream {
        address sender;
        address payee;
        uint128 total; // what the receiver will have earned by `end`; lowered to the earned amount if stopped
        uint128 paid; // what has been paid out to the receiver so far
        uint40 start;
        uint40 end; // moved to the stop time if stopped
        bool stopped;
        bytes32 ref;
    }

    uint256 public constant BPS = 10_000;
    /// @notice A stream cannot run longer than this.
    uint256 public constant MAX_LENGTH = 366 days;

    Receipts public immutable receipts;
    /// @notice Receives the product's cut of what receivers are paid. Fixed forever.
    address public immutable treasury;
    /// @notice The product's cut in basis points. Money returned to a sender is never charged. Fixed forever.
    uint256 public immutable feeBps;

    /// @notice Total streams opened. Stream ids start at 1.
    uint256 public count;
    mapping(uint256 id => Stream) private _streams;

    /// @notice Money that could not be delivered to its owner and waits for them to collect it.
    mapping(address => uint256) public owed;

    event Opened(uint256 indexed id, address indexed sender, address indexed payee, uint256 total, uint40 start, uint40 end, bytes32 ref);
    event Claimed(uint256 indexed id, uint256 toPayee, uint256 fee, uint256 receiptId);
    event Stopped(uint256 indexed id, uint256 earned, uint256 returned);
    event Owed(address indexed to, uint256 amount);
    event Withdrawn(address indexed to, uint256 amount);

    error BadConfig();
    error Zero();
    error BadPayee();
    error BadTimes();
    error NoSuchStream(uint256 id);
    error NotSender();
    error AlreadyOver(uint256 id);
    error NothingToClaim();
    error SendFailed(address to);
    error NothingOwed();

    constructor(Receipts receipts_, address treasury_, uint256 feeBps_) {
        if (address(receipts_).code.length == 0 || treasury_ == address(0) || feeBps_ > 1_000) revert BadConfig();
        receipts = receipts_;
        treasury = treasury_;
        feeBps = feeBps_;
    }

    // ───────────────────────────── opening ─────────────────────────────

    /// @notice Open a stream of `msg.value` to `payee`, earned evenly from `start` to `end`.
    /// @param start When earning begins. 0 means now. It cannot be in the past.
    /// @param end When everything has been earned. After `start`, and at most 366 days after it.
    function open(address payee, uint40 start, uint40 end, bytes32 ref) external payable nonReentrant returns (uint256 id) {
        if (msg.value == 0 || msg.value > type(uint128).max) revert Zero();
        if (payee == address(0) || payee == address(this) || payee == msg.sender) revert BadPayee();
        if (start == 0) start = uint40(block.timestamp);
        if (start < block.timestamp || end <= start || end > uint256(start) + MAX_LENGTH) revert BadTimes();

        id = ++count;
        _streams[id] = Stream({
            sender: msg.sender,
            payee: payee,
            total: uint128(msg.value),
            paid: 0,
            start: start,
            end: end,
            stopped: false,
            ref: ref
        });
        emit Opened(id, msg.sender, payee, msg.value, start, end, ref);
    }

    // ───────────────────────────── taking and stopping ─────────────────────────────

    /// @notice Pay the receiver everything earned so far and not yet paid. Anyone may call this.
    function claim(uint256 id) external nonReentrant {
        Stream storage s = _get(id);
        uint256 due = _earned(s) - s.paid;
        if (due == 0) revert NothingToClaim();
        _pay(id, s, due);
    }

    /// @notice The sender stops the stream. The receiver is paid what was earned up to now; the rest returns.
    function stop(uint256 id) external nonReentrant {
        Stream storage s = _get(id);
        if (msg.sender != s.sender) revert NotSender();
        if (s.stopped || block.timestamp >= s.end) revert AlreadyOver(id);

        uint256 earned = _earned(s);
        uint256 back = s.total - earned;
        uint256 due = earned - s.paid;
        s.total = uint128(earned);
        s.end = uint40(block.timestamp);
        s.stopped = true;
        emit Stopped(id, earned, back);

        if (due > 0) _pay(id, s, due);
        if (back > 0) _sendOrOwe(s.sender, back);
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

    function get(uint256 id) external view returns (Stream memory) {
        return _get(id);
    }

    /// @notice What the receiver has earned so far, whether or not it has been paid out.
    function earned(uint256 id) external view returns (uint256) {
        return _earned(_get(id));
    }

    /// @notice What `claim` would pay the receiver right now.
    function claimable(uint256 id) external view returns (uint256) {
        Stream storage s = _get(id);
        return _earned(s) - s.paid;
    }

    // ───────────────────────────── internals ─────────────────────────────

    function _get(uint256 id) private view returns (Stream storage s) {
        s = _streams[id];
        if (s.sender == address(0)) revert NoSuchStream(id);
    }

    /// @dev Nothing before the start, everything from the end, and an even share of the time in between.
    function _earned(Stream storage s) private view returns (uint256) {
        if (block.timestamp <= s.start) return 0;
        if (block.timestamp >= s.end) return s.total;
        return uint256(s.total) * (block.timestamp - s.start) / (s.end - s.start);
    }

    /// @dev The receiver cannot block a payout, theirs or the sender's refund: money they refuse waits in `owed`.
    function _pay(uint256 id, Stream storage s, uint256 amount) private {
        s.paid += uint128(amount);
        uint256 fee = amount * feeBps / BPS;
        uint256 receiptId = receipts.record(s.sender, s.payee, address(0), amount, fee, s.ref, bytes32(0));
        emit Claimed(id, amount - fee, fee, receiptId);
        _sendOrOwe(s.payee, amount - fee);
        if (fee > 0) _sendOrOwe(treasury, fee);
    }

    function _sendOrOwe(address to, uint256 amount) private {
        if (!Send.tryNative(to, amount)) {
            owed[to] += amount;
            emit Owed(to, amount);
        }
    }
}
