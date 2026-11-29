// SPDX-License-Identifier: MIT
pragma solidity 0.8.23;

/// @title Receipts
/// @notice The one numbered record of every payment. Any contract may write a receipt, and each receipt names the
///         contract that wrote it (`source`). Readers decide which sources they trust; the product trusts only its own
///         checkout, escrow and pass contracts. There is no owner and nothing here can be changed or removed.
contract Receipts {
    struct Receipt {
        address source; // the contract that took the payment and wrote this record
        address payer;
        address payee;
        address token; // address(0) for native QIE
        uint128 amount; // gross amount the payer paid, in the token's smallest unit
        uint128 fee; // the part of `amount` that went to the product
        uint64 time;
        bytes32 ref; // what was paid for (a block of a page); zero for a plain payment
    }

    /// @notice Total receipts written. Receipt ids start at 1.
    uint256 public count;

    mapping(uint256 id => Receipt) private _receipts;

    /// @notice Latest receipt a payer holds for a reference, per source. Zero if none.
    mapping(address source => mapping(address payer => mapping(bytes32 ref => uint256 id))) public latest;

    /// @notice How many receipts a payee has received, per source.
    mapping(address source => mapping(address payee => uint256)) public receivedCount;

    /// @param memoHash keccak256 of a note kept off-chain, or zero. Binds a note to its payment without publishing it.
    event Recorded(
        uint256 indexed id,
        address indexed source,
        address indexed payer,
        address payee,
        address token,
        uint256 amount,
        uint256 fee,
        bytes32 ref,
        bytes32 memoHash
    );

    error AmountTooLarge();
    error NoSuchReceipt(uint256 id);

    /// @notice Write a receipt. The caller is recorded as its source.
    function record(
        address payer,
        address payee,
        address token,
        uint256 amount,
        uint256 fee,
        bytes32 ref,
        bytes32 memoHash
    ) external returns (uint256 id) {
        if (amount > type(uint128).max || fee > amount) revert AmountTooLarge();
        id = ++count;
        _receipts[id] = Receipt({
            source: msg.sender,
            payer: payer,
            payee: payee,
            token: token,
            amount: uint128(amount),
            fee: uint128(fee),
            time: uint64(block.timestamp),
            ref: ref
        });
        latest[msg.sender][payer][ref] = id;
        unchecked {
            ++receivedCount[msg.sender][payee];
        }
        emit Recorded(id, msg.sender, payer, payee, token, amount, fee, ref, memoHash);
    }

    function get(uint256 id) external view returns (Receipt memory r) {
        r = _receipts[id];
        if (r.source == address(0)) revert NoSuchReceipt(id);
    }

    /// @notice True if `payer` holds a receipt from `source` for `ref`.
    /// @dev This says nothing about who was paid or how much. A reference only proves a purchase if it is bound to
    ///      the seller (the product derives it from the seller's address), and the amount must be read with `get`.
    function hasPaid(address source, address payer, bytes32 ref) external view returns (bool) {
        return latest[source][payer][ref] != 0;
    }
}
