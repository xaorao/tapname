// SPDX-License-Identifier: MIT
pragma solidity 0.8.23;

import {ReentrancyGuard} from "openzeppelin-contracts/contracts/utils/ReentrancyGuard.sol";

import {Receipts} from "./Receipts.sol";
import {Send} from "./Send.sol";

/// @title Escrow
/// @notice Holds a payment for something delivered later: a booking, a paid message, a commission.
///         The money can only ever go to one of two people: the buyer who paid it or the seller it is for.
///         Three clocks, fixed when the buyer pays, decide who may move it and when. There is no arbiter:
///         nobody, including whoever deployed this, can decide a deal or touch its money.
/// @dev No owner, no pause, no upgrade. Native QIE only.
///
///      Who can do what with an open deal:
///        buyer   release()            at any time: pays the seller
///        buyer   cancel()             before `cancelBy`: refunds the buyer
///        seller  refund()             at any time: refunds the buyer
///        anyone  claim()              from `releaseAt` until `expiresAt`, if the deal has a release time: pays the seller
///        anyone  expire()             from `expiresAt`: refunds the buyer
contract Escrow is ReentrancyGuard {
    enum State {
        None,
        Open,
        Released,
        Refunded
    }

    struct Deal {
        address buyer;
        address seller;
        uint128 amount;
        State state;
        uint40 cancelBy; // the buyer may cancel before this time; 0 means the buyer cannot cancel
        uint40 releaseAt; // the seller may claim from this time; 0 means only the buyer can release
        uint40 expiresAt; // from this time anyone may send the money back to the buyer
        bytes32 ref; // what the deal is for
    }

    uint256 public constant BPS = 10_000;
    /// @notice A deal cannot stay open longer than this.
    uint256 public constant MAX_LIFE = 366 days;
    /// @notice A deal with a release time leaves at least this long between it and the expiry, so the time in which
    ///         the seller can be paid is never too short to use.
    uint256 public constant MIN_CLAIM_WINDOW = 3 days;

    Receipts public immutable receipts;
    /// @notice Receives the product's cut when a deal pays out. Fixed forever.
    address public immutable treasury;
    /// @notice The product's cut in basis points, taken only when the seller is paid. Fixed forever.
    uint256 public immutable feeBps;

    /// @notice Total deals opened. Deal ids start at 1.
    uint256 public count;
    mapping(uint256 id => Deal) private _deals;

    /// @notice Money that could not be delivered to its owner and waits for them to collect it.
    mapping(address => uint256) public owed;

    event Opened(
        uint256 indexed id,
        address indexed buyer,
        address indexed seller,
        uint256 amount,
        uint40 cancelBy,
        uint40 releaseAt,
        uint40 expiresAt,
        bytes32 ref,
        bytes32 memoHash
    );
    /// @param by Who settled it: the buyer (release), or whoever called claim.
    event Released(uint256 indexed id, address indexed by, uint256 toSeller, uint256 fee, uint256 receiptId);
    /// @param by Who settled it: the buyer (cancel), the seller (refund), or anyone (expire).
    event Refunded(uint256 indexed id, address indexed by, uint256 amount);
    event Owed(address indexed to, uint256 amount);
    event Withdrawn(address indexed to, uint256 amount);

    error BadConfig();
    error Zero();
    error BadSeller();
    error BadClocks();
    error NoSuchDeal(uint256 id);
    error NotOpen(uint256 id);
    error NotBuyer();
    error NotSeller();
    error TooLateToCancel(uint256 cancelBy);
    error NoClaim();
    error TooEarly(uint256 notBefore);
    error TooLateToClaim(uint256 expiresAt);
    error SendFailed(address to);
    error NothingOwed();

    constructor(Receipts receipts_, address treasury_, uint256 feeBps_) {
        if (address(receipts_).code.length == 0 || treasury_ == address(0) || feeBps_ > 1_000) revert BadConfig();
        receipts = receipts_;
        treasury = treasury_;
        feeBps = feeBps_;
    }

    // ───────────────────────────── opening ─────────────────────────────

    /// @notice Pay `msg.value` into a new deal for `seller`.
    /// @param cancelBy The buyer may cancel before this time. 0: the buyer cannot cancel.
    /// @param releaseAt The seller can be paid from this time until `expiresAt`. 0: only the buyer can release.
    ///        It cannot already have passed, and must be at least `MIN_CLAIM_WINDOW` before `expiresAt`.
    /// @param expiresAt From this time anyone may refund the buyer. Must be in the future, at most a year away,
    ///        and later than `releaseAt`.
    function open(address seller, bytes32 ref, bytes32 memoHash, uint40 cancelBy, uint40 releaseAt, uint40 expiresAt)
        external
        payable
        nonReentrant
        returns (uint256 id)
    {
        if (msg.value == 0) revert Zero();
        if (msg.value > type(uint128).max) revert Zero();
        if (seller == address(0) || seller == address(this) || seller == msg.sender) revert BadSeller();
        if (
            expiresAt <= block.timestamp || expiresAt > block.timestamp + MAX_LIFE
                || (releaseAt != 0
                    && (releaseAt <= block.timestamp || uint256(releaseAt) + MIN_CLAIM_WINDOW > expiresAt
                        || cancelBy > releaseAt))
                || cancelBy > expiresAt
        ) revert BadClocks();

        id = ++count;
        _deals[id] = Deal({
            buyer: msg.sender,
            seller: seller,
            amount: uint128(msg.value),
            state: State.Open,
            cancelBy: cancelBy,
            releaseAt: releaseAt,
            expiresAt: expiresAt,
            ref: ref
        });
        emit Opened(id, msg.sender, seller, msg.value, cancelBy, releaseAt, expiresAt, ref, memoHash);
    }

    // ───────────────────────────── paying the seller ─────────────────────────────

    /// @notice The buyer confirms and pays the seller. Allowed at any time while the deal is open.
    function release(uint256 id) external nonReentrant {
        Deal storage d = _open(id);
        if (msg.sender != d.buyer) revert NotBuyer();
        _payOut(id, d);
    }

    /// @notice Pays the seller of a deal whose release time has come and whose expiry has not. Only for deals that
    ///         have a release time. Anyone may call this: it can only pay the seller, so a seller who is away is
    ///         still paid. From `expiresAt` the money can only go back to the buyer, unless the buyer releases it,
    ///         so the clock alone says where it goes and nobody has to win a race.
    function claim(uint256 id) external nonReentrant {
        Deal storage d = _open(id);
        if (d.releaseAt == 0) revert NoClaim();
        if (block.timestamp < d.releaseAt) revert TooEarly(d.releaseAt);
        if (block.timestamp >= d.expiresAt) revert TooLateToClaim(d.expiresAt);
        _payOut(id, d);
    }

    // ───────────────────────────── refunding the buyer ─────────────────────────────

    /// @notice The buyer changes their mind, before the deal's cancel time.
    function cancel(uint256 id) external nonReentrant {
        Deal storage d = _open(id);
        if (msg.sender != d.buyer) revert NotBuyer();
        if (block.timestamp >= d.cancelBy) revert TooLateToCancel(d.cancelBy);
        _refund(id, d);
    }

    /// @notice The seller gives the money back. Allowed at any time while the deal is open.
    function refund(uint256 id) external nonReentrant {
        Deal storage d = _open(id);
        if (msg.sender != d.seller) revert NotSeller();
        _refund(id, d);
    }

    /// @notice Sends the money of an expired deal back to its buyer. Anyone may call this; nobody's
    ///         permission is needed, so a deal can never be stuck.
    function expire(uint256 id) external nonReentrant {
        Deal storage d = _open(id);
        if (block.timestamp < d.expiresAt) revert TooEarly(d.expiresAt);
        _refund(id, d);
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

    function get(uint256 id) external view returns (Deal memory d) {
        d = _deals[id];
        if (d.state == State.None) revert NoSuchDeal(id);
    }

    // ───────────────────────────── internals ─────────────────────────────

    function _open(uint256 id) private view returns (Deal storage d) {
        d = _deals[id];
        if (d.state == State.None) revert NoSuchDeal(id);
        if (d.state != State.Open) revert NotOpen(id);
    }

    /// @dev The seller's money must arrive or the whole payout is undone, so the deal stays open and the buyer
    ///      can still be refunded. The fee is never allowed to block a payout.
    function _payOut(uint256 id, Deal storage d) private {
        d.state = State.Released;
        uint256 amount = d.amount;
        uint256 fee = amount * feeBps / BPS;
        uint256 receiptId = receipts.record(d.buyer, d.seller, address(0), amount, fee, d.ref, bytes32(0));
        emit Released(id, msg.sender, amount - fee, fee, receiptId);

        (bool ok,) = d.seller.call{value: amount - fee}("");
        if (!ok) revert SendFailed(d.seller);
        if (fee > 0) _sendOrOwe(treasury, fee);
    }

    /// @dev A refund never fails: if the buyer's address refuses the money, it waits for them in `owed`.
    function _refund(uint256 id, Deal storage d) private {
        d.state = State.Refunded;
        uint256 amount = d.amount;
        emit Refunded(id, msg.sender, amount);
        _sendOrOwe(d.buyer, amount);
    }

    function _sendOrOwe(address to, uint256 amount) private {
        if (!Send.tryNative(to, amount)) {
            owed[to] += amount;
            emit Owed(to, amount);
        }
    }
}
