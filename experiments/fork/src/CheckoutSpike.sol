// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface IZone {
    function domainExistsByName(string calldata name, string calldata tld) external view returns (bool);
    function domainOwnerByName(string calldata name, string calldata tld) external view returns (address);
}

interface IRouter {
    function WETH() external view returns (address);
    function getAmountsIn(uint256 amountOut, address[] calldata path) external view returns (uint256[] memory);
    function swapETHForExactTokens(uint256 amountOut, address[] calldata path, address to, uint256 deadline)
        external
        payable
        returns (uint256[] memory);
}

interface IFeed {
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80);
}

/// @notice Experiment only. One checkout for a `.qie` name: pay in QUSDC, in native QIE, or in QIE swapped to QUSDC.
/// The owner is paid in the same transaction and the payer gets a numbered receipt.
contract CheckoutSpike is ReentrancyGuard {
    using SafeERC20 for IERC20;

    struct Receipt {
        address payer;
        address payee;
        address token; // address(0) for native QIE
        uint256 amount; // gross
        uint256 fee;
        uint64 time;
        bytes32 blockRef; // which block of the page was paid for
    }

    IERC20 public immutable qusdc;
    IRouter public immutable router;
    IZone public immutable zone;
    IFeed public immutable feed;
    address public immutable wqie;
    address public immutable treasury;
    uint256 public immutable feeBps;
    uint256 public immutable maxDevBps;
    uint256 public immutable maxFeedAge;

    uint256 public nextReceipt;
    mapping(uint256 => Receipt) public receipts;
    mapping(address => mapping(bytes32 => uint256)) public receiptOf; // payer => blockRef => latest receipt id

    event Paid(
        uint256 indexed id, address indexed payer, address indexed payee, address token, uint256 amount, uint256 fee, bytes32 blockRef, string memo
    );

    error NameNotFound();
    error PayeeChanged(address resolved);
    error Zero();
    error FeedStale();
    error FeedBad();
    error TooExpensive(uint256 fair, uint256 quoted);
    error ValueTooLow();
    error SendFailed();
    error OnlyRouter();

    constructor(IERC20 q, IRouter r, IZone z, IFeed f, address treasury_, uint256 feeBps_, uint256 maxDevBps_, uint256 maxFeedAge_) {
        (qusdc, router, zone, feed, treasury, feeBps, maxDevBps, maxFeedAge) = (q, r, z, f, treasury_, feeBps_, maxDevBps_, maxFeedAge_);
        wqie = r.WETH();
    }

    function resolve(string calldata name) public view returns (address owner) {
        if (!zone.domainExistsByName(name, "qie")) revert NameNotFound();
        owner = zone.domainOwnerByName(name, "qie");
        if (owner == address(0)) revert NameNotFound();
    }

    /// @notice Pay a name in QUSDC. Needs an approval first.
    function payQusdc(string calldata name, address expected, uint256 amount, bytes32 blockRef, string calldata memo)
        external
        nonReentrant
        returns (uint256 id)
    {
        address payee = _payee(name, expected);
        if (amount == 0) revert Zero();
        uint256 fee = amount * feeBps / 10_000;
        qusdc.safeTransferFrom(msg.sender, payee, amount - fee);
        if (fee > 0) qusdc.safeTransferFrom(msg.sender, treasury, fee);
        id = _receipt(msg.sender, payee, address(qusdc), amount, fee, blockRef, memo);
    }

    /// @notice Pay a name in native QIE, no swap.
    function payNative(string calldata name, address expected, bytes32 blockRef, string calldata memo)
        external
        payable
        nonReentrant
        returns (uint256 id)
    {
        address payee = _payee(name, expected);
        if (msg.value == 0) revert Zero();
        uint256 fee = msg.value * feeBps / 10_000;
        _send(payee, msg.value - fee);
        if (fee > 0) _send(treasury, fee);
        id = _receipt(msg.sender, payee, address(0), msg.value, fee, blockRef, memo);
    }

    /// @notice Pay a QUSDC price with native QIE. The contract buys exactly `amount` QUSDC on QIEDEX and returns the change.
    function paySwap(string calldata name, address expected, uint256 amount, bytes32 blockRef, string calldata memo)
        external
        payable
        nonReentrant
        returns (uint256 id)
    {
        address payee = _payee(name, expected);
        if (amount == 0) revert Zero();
        _buy(amount);
        uint256 fee = amount * feeBps / 10_000;
        qusdc.safeTransfer(payee, amount - fee);
        if (fee > 0) qusdc.safeTransfer(treasury, fee);
        id = _receipt(msg.sender, payee, address(qusdc), amount, fee, blockRef, memo);
    }

    receive() external payable {
        if (msg.sender != address(router)) revert OnlyRouter();
    }

    /// @dev Buy exactly `amount` QUSDC with the caller's QIE, bounded by the price feed, and return the change.
    function _buy(uint256 amount) private {
        (, int256 answer,, uint256 updatedAt,) = feed.latestRoundData();
        if (answer <= 0) revert FeedBad();
        if (block.timestamp > updatedAt && block.timestamp - updatedAt > maxFeedAge) revert FeedStale();
        // fair QIE (18 dp) for `amount` QUSDC (6 dp) at a price with 8 dp
        uint256 fair = amount * 1e20 / uint256(answer);
        address[] memory path = new address[](2);
        (path[0], path[1]) = (wqie, address(qusdc));
        uint256 quoted = router.getAmountsIn(amount, path)[0];
        if (quoted > fair * (10_000 + maxDevBps) / 10_000) revert TooExpensive(fair, quoted);
        if (msg.value < quoted) revert ValueTooLow();
        uint256 before = address(this).balance - msg.value;
        router.swapETHForExactTokens{value: quoted}(amount, path, address(this), block.timestamp);
        uint256 change = address(this).balance - before;
        if (change > 0) _send(msg.sender, change);
    }

    function _payee(string calldata name, address expected) private view returns (address payee) {
        payee = resolve(name);
        if (payee != expected) revert PayeeChanged(payee);
    }

    function _receipt(address payer, address payee, address token, uint256 amount, uint256 fee, bytes32 blockRef, string calldata memo)
        private
        returns (uint256 id)
    {
        id = ++nextReceipt;
        receipts[id] = Receipt(payer, payee, token, amount, fee, uint64(block.timestamp), blockRef);
        receiptOf[payer][blockRef] = id;
        emit Paid(id, payer, payee, token, amount, fee, blockRef, memo);
    }

    function _send(address to, uint256 v) private {
        (bool ok,) = to.call{value: v}("");
        if (!ok) revert SendFailed();
    }
}
