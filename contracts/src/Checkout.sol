// SPDX-License-Identifier: MIT
pragma solidity 0.8.23;

import {IERC20} from "openzeppelin-contracts/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "openzeppelin-contracts/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "openzeppelin-contracts/contracts/utils/ReentrancyGuard.sol";

import {IFeed, IRouter, IZone} from "./interfaces/IQie.sol";
import {Receipts} from "./Receipts.sol";

/// @title Checkout
/// @notice The one way money moves in the product. A payer pays a `.qie` name or an address in native QIE, in QUSDC,
///         or in QIE swapped to an exact QUSDC amount. The payee is paid inside the same transaction and a receipt is
///         written. The contract keeps nothing between payments.
/// @dev No owner, no pause, no upgrade, no withdrawal function. Every setting is fixed at deployment.
contract Checkout is ReentrancyGuard {
    using SafeERC20 for IERC20;

    /// @param name A `.qie` label in lower case, or empty to pay `payee` directly.
    /// @param payee The address the payer was shown. With a name, the payment reverts unless the name resolves to it.
    /// @param ref What is being paid for; zero for a plain payment.
    /// @param memoHash keccak256 of a note kept off-chain, or zero.
    /// @param affiliate Who referred the payer, or zero. Paid only if the payee has set an affiliate share for `ref`.
    struct Pay {
        string name;
        address payee;
        bytes32 ref;
        bytes32 memoHash;
        address affiliate;
    }

    struct Share {
        address to;
        uint16 bps;
    }

    struct Terms {
        uint16 affiliateBps;
        Share[] shares;
    }

    uint256 public constant BPS = 10_000;
    uint256 public constant MAX_SHARES = 5;

    Receipts public immutable receipts;
    IZone public immutable zone;
    IRouter public immutable router;
    IFeed public immutable feed;
    IERC20 public immutable qusdc;
    address public immutable wqie;

    /// @notice Receives the product's cut. Fixed forever.
    address public immutable treasury;
    /// @notice The product's cut in basis points. Fixed forever.
    uint256 public immutable feeBps;
    /// @notice Largest QUSDC amount one swap payment may buy.
    uint256 public immutable maxSwap;
    /// @notice How far above the price feed a swap quote may be, in basis points.
    uint256 public immutable maxDevBps;
    /// @notice Oldest price-feed answer a swap may rely on, in seconds.
    uint256 public immutable maxFeedAge;
    /// @dev Multiplier that turns (QUSDC amount / feed answer) into QIE wei.
    uint256 private immutable FAIR_SCALE;

    /// @dev Terms a payee has set for one of their own references. Only the payee can set them.
    mapping(address payee => mapping(bytes32 ref => Terms)) private _terms;

    event TermsSet(address indexed payee, bytes32 indexed ref, uint16 affiliateBps, Share[] shares);
    /// @notice Part of a payment that went to someone other than the payee, under the payee's own terms.
    event Shared(uint256 indexed receiptId, address indexed to, address token, uint256 amount, bool affiliate);

    error BadConfig();
    error NameNotFound();
    error PayeeChanged(address resolved);
    error BadPayee();
    error Zero();
    error SwapTooLarge(uint256 amount, uint256 max);
    error FeedStale(uint256 updatedAt);
    error FeedBad();
    error TooExpensive(uint256 fair, uint256 quoted);
    error ValueTooLow(uint256 needed);
    error SendFailed(address to);
    error OnlyRouter();
    error BadTerms();
    error LeftBehind();

    constructor(
        Receipts receipts_,
        IZone zone_,
        IRouter router_,
        IFeed feed_,
        IERC20 qusdc_,
        address treasury_,
        uint256 feeBps_,
        uint256 maxSwap_,
        uint256 maxDevBps_,
        uint256 maxFeedAge_
    ) {
        if (
            address(receipts_).code.length == 0 || address(zone_).code.length == 0 || address(router_).code.length == 0
                || address(feed_).code.length == 0 || address(qusdc_).code.length == 0 || treasury_ == address(0)
                || feeBps_ > 1_000 || maxDevBps_ > BPS || maxFeedAge_ == 0
        ) revert BadConfig();
        receipts = receipts_;
        zone = zone_;
        router = router_;
        feed = feed_;
        qusdc = qusdc_;
        wqie = router_.WETH();
        treasury = treasury_;
        feeBps = feeBps_;
        maxSwap = maxSwap_;
        maxDevBps = maxDevBps_;
        maxFeedAge = maxFeedAge_;
        // fair QIE wei = amount (6 decimals) * 10^(18 - 6 + feedDecimals) / answer
        FAIR_SCALE = 10 ** (12 + uint256(feed_.decimals()));
    }

    // ───────────────────────────── paying ─────────────────────────────

    /// @notice Pay in native QIE. The whole `msg.value` is the payment.
    function payNative(Pay calldata p) external payable nonReentrant returns (uint256 id) {
        uint256 nativeBefore = address(this).balance - msg.value;
        if (msg.value == 0) revert Zero();
        id = _settle(address(0), msg.sender, _payee(p), msg.value, p);
        if (address(this).balance != nativeBefore) revert LeftBehind();
    }

    /// @notice Pay in QUSDC. The payer must have approved this contract for `amount`.
    function payQusdc(Pay calldata p, uint256 amount) external nonReentrant returns (uint256 id) {
        uint256 tokenBefore = qusdc.balanceOf(address(this));
        if (amount == 0) revert Zero();
        id = _settle(address(qusdc), msg.sender, _payee(p), amount, p);
        if (qusdc.balanceOf(address(this)) != tokenBefore) revert LeftBehind();
    }

    /// @notice Pay an exact QUSDC amount with native QIE. The contract buys exactly `amount` QUSDC on QIEDEX, pays,
    ///         and returns unspent QIE to the payer. `msg.value` is the most the payer is willing to spend.
    function paySwap(Pay calldata p, uint256 amount) external payable nonReentrant returns (uint256 id) {
        uint256 nativeBefore = address(this).balance - msg.value;
        uint256 tokenBefore = qusdc.balanceOf(address(this));
        if (amount == 0) revert Zero();
        if (amount > maxSwap) revert SwapTooLarge(amount, maxSwap);
        address payee = _payee(p);

        (uint256 fair, uint256 quoted) = swapQuote(amount);
        if (quoted > fair * (BPS + maxDevBps) / BPS) revert TooExpensive(fair, quoted);
        if (msg.value < quoted) revert ValueTooLow(quoted);

        address[] memory path = new address[](2);
        (path[0], path[1]) = (wqie, address(qusdc));
        router.swapETHForExactTokens{value: quoted}(amount, path, address(this), block.timestamp);
        if (qusdc.balanceOf(address(this)) - tokenBefore != amount) revert LeftBehind();

        id = _settle(address(qusdc), address(this), payee, amount, p);

        uint256 change = address(this).balance - nativeBefore;
        if (change > 0) _sendNative(msg.sender, change);
        if (address(this).balance != nativeBefore || qusdc.balanceOf(address(this)) != tokenBefore) {
            revert LeftBehind();
        }
    }

    /// @dev Only the router may send QIE here, as the unspent part of a swap.
    receive() external payable {
        if (msg.sender != address(router)) revert OnlyRouter();
    }

    // ───────────────────────────── terms ─────────────────────────────

    /// @notice Set how payments to the caller for `ref` are shared. Only affects the caller's own incoming payments.
    /// @param affiliateBps Share of the payee's part paid to whoever referred the payer. Zero turns affiliates off.
    /// @param shares Fixed co-payees, each with a share of the payee's part. Empty clears them.
    function setTerms(bytes32 ref, uint16 affiliateBps, Share[] calldata shares) external {
        if (shares.length > MAX_SHARES) revert BadTerms();
        uint256 total = affiliateBps;
        Terms storage t = _terms[msg.sender][ref];
        delete t.shares;
        for (uint256 i; i < shares.length; ++i) {
            if (shares[i].to == address(0) || shares[i].to == address(this) || shares[i].bps == 0) revert BadTerms();
            total += shares[i].bps;
            t.shares.push(shares[i]);
        }
        if (total > BPS) revert BadTerms();
        t.affiliateBps = affiliateBps;
        emit TermsSet(msg.sender, ref, affiliateBps, shares);
    }

    function termsOf(address payee, bytes32 ref) external view returns (Terms memory) {
        return _terms[payee][ref];
    }

    // ───────────────────────────── views ─────────────────────────────

    /// @notice The owner of a `.qie` name. Reverts if the name does not exist.
    function resolve(string calldata name) public view returns (address owner) {
        if (!zone.domainExistsByName(name, "qie")) revert NameNotFound();
        owner = zone.domainOwnerByName(name, "qie");
        if (owner == address(0)) revert NameNotFound();
    }

    /// @notice What buying `amount` QUSDC costs: the feed's fair price and the pool's quote, both in QIE wei.
    ///         Reverts if the feed is unusable.
    function swapQuote(uint256 amount) public view returns (uint256 fair, uint256 quoted) {
        (, int256 answer,, uint256 updatedAt,) = feed.latestRoundData();
        if (answer <= 0) revert FeedBad();
        if (block.timestamp > updatedAt && block.timestamp - updatedAt > maxFeedAge) revert FeedStale(updatedAt);
        fair = amount * FAIR_SCALE / uint256(answer);
        address[] memory path = new address[](2);
        (path[0], path[1]) = (wqie, address(qusdc));
        quoted = router.getAmountsIn(amount, path)[0];
    }

    // ───────────────────────────── internals ─────────────────────────────

    function _payee(Pay calldata p) private view returns (address payee) {
        payee = p.payee;
        if (bytes(p.name).length != 0) {
            address resolved = resolve(p.name);
            if (resolved != payee) revert PayeeChanged(resolved);
        }
        if (payee == address(0) || payee == address(this)) revert BadPayee();
    }

    /// @dev Writes the receipt, then moves `amount` of `token` from `from` to the treasury, the payee's co-payees
    ///      and the payee. `from` is the payer, or this contract after a swap.
    function _settle(address token, address from, address payee, uint256 amount, Pay calldata p)
        private
        returns (uint256 id)
    {
        uint256 fee = amount * feeBps / BPS;
        id = receipts.record(msg.sender, payee, token, amount, fee, p.ref, p.memoHash);

        uint256 net = amount - fee;
        if (fee > 0) _move(token, from, treasury, fee);
        uint256 toPayee = net - _payShares(id, token, from, payee, net, p);
        if (toPayee > 0) _move(token, from, payee, toPayee);
    }

    /// @dev Pays the affiliate and the fixed co-payees their parts of `net` under the payee's terms for `p.ref`.
    function _payShares(uint256 id, address token, address from, address payee, uint256 net, Pay calldata p)
        private
        returns (uint256 paid)
    {
        Terms storage t = _terms[payee][p.ref];
        address affiliate = p.affiliate;
        if (t.affiliateBps != 0 && affiliate != address(0) && affiliate != payee && affiliate != address(this)) {
            paid += _share(id, token, from, affiliate, net * t.affiliateBps / BPS, true);
        }
        uint256 n = t.shares.length;
        for (uint256 i; i < n; ++i) {
            paid += _share(id, token, from, t.shares[i].to, net * t.shares[i].bps / BPS, false);
        }
    }

    function _share(uint256 id, address token, address from, address to, uint256 cut, bool affiliate)
        private
        returns (uint256)
    {
        if (cut == 0) return 0;
        _move(token, from, to, cut);
        emit Shared(id, to, token, cut, affiliate);
        return cut;
    }

    function _move(address token, address from, address to, uint256 amount) private {
        if (token == address(0)) {
            _sendNative(to, amount);
        } else if (from == address(this)) {
            IERC20(token).safeTransfer(to, amount);
        } else {
            IERC20(token).safeTransferFrom(from, to, amount);
        }
    }

    function _sendNative(address to, uint256 amount) private {
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert SendFailed(to);
    }
}
