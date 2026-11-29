// SPDX-License-Identifier: MIT
pragma solidity ^0.8.12;

// Compiles the unmodified third-party contracts the product deploys, so their artifacts exist in `out/`.
import {EntryPoint} from "account-abstraction/core/EntryPoint.sol";
import {VerifyingPaymaster} from "account-abstraction/samples/VerifyingPaymaster.sol";
import {CoinbaseSmartWalletFactory} from "smart-wallet/CoinbaseSmartWalletFactory.sol";
