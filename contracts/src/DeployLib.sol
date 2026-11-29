// SPDX-License-Identifier: MIT
pragma solidity 0.8.23;

import {IERC20} from "openzeppelin-contracts/contracts/token/ERC20/IERC20.sol";
import {IEntryPoint} from "account-abstraction/interfaces/IEntryPoint.sol";
import {EntryPoint} from "account-abstraction/core/EntryPoint.sol";
import {VerifyingPaymaster} from "account-abstraction/samples/VerifyingPaymaster.sol";
import {CoinbaseSmartWalletFactory} from "smart-wallet/CoinbaseSmartWalletFactory.sol";

import {TapWallet} from "./account/TapWallet.sol";
import {Checkout} from "./Checkout.sol";
import {Campaigns} from "./Campaigns.sol";
import {Escrow} from "./Escrow.sol";
import {Receipts} from "./Receipts.sol";
import {Streams} from "./Streams.sol";
import {IFeed, IRouter, IZone} from "./interfaces/IQie.sol";

/// @notice One place that deploys the whole product, used by the deploy script and by the tests, so both run the
///         same steps with the same settings.
library DeployLib {
    struct Config {
        address zone;
        address router;
        address feed;
        address qusdc;
        address treasury;
        address sponsorSigner; // signs gas-sponsorship approvals for the paymaster
        uint256 feeBps;
        uint256 maxSwap;
        uint256 maxDevBps;
        uint256 maxFeedAge;
    }

    struct Deployed {
        EntryPoint entryPoint;
        TapWallet walletImplementation;
        CoinbaseSmartWalletFactory factory;
        VerifyingPaymaster paymaster;
        Receipts receipts;
        Checkout checkout;
        Escrow escrow;
        Campaigns campaigns;
        Streams streams;
    }

    /// @notice QIE mainnet (chain 1990) addresses and the product's settings.
    function qieMainnet(address treasury, address sponsorSigner) internal pure returns (Config memory) {
        return Config({
            zone: 0x9aab56e7727af53A3131985BFB16d845319b7bdc,
            router: 0x08cd2e72e156D8563B4351eb4065C262A9f553Ef,
            feed: 0x3Bc617cF3A4Bb77003e4c556B87b13D556903D17,
            qusdc: 0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5,
            treasury: treasury,
            sponsorSigner: sponsorSigner,
            feeBps: 100, // 1%
            maxSwap: 20e6, // 20 QUSDC: swap cost stays under 1% at this size
            maxDevBps: 800, // a swap may cost at most 8% more than the feed says
            // The feed is updated when the price moves, not on a clock: over its first 20,380 rounds it went more than
            // 12 hours without an update 141 times, more than 72 hours 6 times and more than 7 days once. A swap is
            // also bounded by the pool's own quote, `maxDevBps` and the payer's `msg.value`.
            maxFeedAge: 7 days
        });
    }

    function deploy(Config memory c) internal returns (Deployed memory d) {
        d.entryPoint = new EntryPoint();
        d.walletImplementation = new TapWallet(address(d.entryPoint));
        d.factory = new CoinbaseSmartWalletFactory(address(d.walletImplementation));
        d.paymaster = new VerifyingPaymaster(IEntryPoint(address(d.entryPoint)), c.sponsorSigner);
        d.receipts = new Receipts();
        d.checkout = new Checkout(
            d.receipts,
            IZone(c.zone),
            IRouter(c.router),
            IFeed(c.feed),
            IERC20(c.qusdc),
            c.treasury,
            c.feeBps,
            c.maxSwap,
            c.maxDevBps,
            c.maxFeedAge
        );
        d.escrow = new Escrow(d.receipts, c.treasury, c.feeBps);
        // Deployed last, so the addresses of everything above stay what they were before it existed.
        d.campaigns = new Campaigns(d.receipts, c.treasury, c.feeBps);
        d.streams = new Streams(d.receipts, c.treasury, c.feeBps);
    }
}
