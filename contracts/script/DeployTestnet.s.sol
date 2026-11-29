// SPDX-License-Identifier: MIT
pragma solidity 0.8.23;

import {Script, console2} from "forge-std/Script.sol";
import {DeployLib} from "../src/DeployLib.sol";
import {TestFeed, TestQusdc, TestRouter, TestZone} from "../src/testnet/StandIns.sol";

/// @notice Deploys the whole product on QIE testnet (chain 1983), on top of stand-ins for the name registry, QUSDC,
///         the exchange and the price feed, which testnet does not have. The product's own contracts are exactly
///         the ones that go to mainnet; only the four addresses they are given differ.
/// @dev Environment: TREASURY, SPONSOR_SIGNER, SPONSOR_DEPOSIT (wei, optional), TESTNET_USD_PER_QIE_E8 (optional).
///      The test price defaults to $5,000 a QIE, so that the 2 test QIE a faucet gives cover many test payments.
contract DeployTestnet is Script {
    function run() external {
        require(block.chainid == 1983 || block.chainid == 31337, "testnet only");
        address treasury = vm.envAddress("TREASURY");
        address sponsorSigner = vm.envAddress("SPONSOR_SIGNER");
        uint256 deposit = vm.envOr("SPONSOR_DEPOSIT", uint256(0));
        int256 price = int256(vm.envOr("TESTNET_USD_PER_QIE_E8", uint256(5_000e8)));

        // The two mainnet names the tests pay, held by their mainnet owner here too.
        string[] memory names = new string[](2);
        address[] memory owners = new address[](2);
        (names[0], owners[0]) = ("anish", 0xE63A7e2C9B068056916d02807A976d42d460C92f);
        (names[1], owners[1]) = ("testqa", 0xE63A7e2C9B068056916d02807A976d42d460C92f);

        vm.startBroadcast();
        TestZone zone = new TestZone(names, owners);
        TestQusdc qusdc = new TestQusdc();
        TestFeed feed = new TestFeed(price);
        TestRouter router = new TestRouter(feed, qusdc);
        DeployLib.Config memory c = DeployLib.Config({
            zone: address(zone),
            router: address(router),
            feed: address(feed),
            qusdc: address(qusdc),
            treasury: treasury,
            sponsorSigner: sponsorSigner,
            feeBps: 100,
            maxSwap: 20e6,
            maxDevBps: 800,
            maxFeedAge: 7 days
        });
        DeployLib.Deployed memory d = DeployLib.deploy(c);
        if (deposit > 0) d.paymaster.deposit{value: deposit}();
        vm.stopBroadcast();

        string memory o = "deployment";
        vm.serializeUint(o, "chainId", block.chainid);
        vm.serializeUint(o, "block", block.number);
        vm.serializeBool(o, "standIns", true);
        vm.serializeAddress(o, "entryPoint", address(d.entryPoint));
        vm.serializeAddress(o, "walletImplementation", address(d.walletImplementation));
        vm.serializeAddress(o, "factory", address(d.factory));
        vm.serializeAddress(o, "paymaster", address(d.paymaster));
        vm.serializeAddress(o, "receipts", address(d.receipts));
        vm.serializeAddress(o, "checkout", address(d.checkout));
        vm.serializeAddress(o, "escrow", address(d.escrow));
        vm.serializeAddress(o, "campaigns", address(d.campaigns));
        vm.serializeAddress(o, "streams", address(d.streams));
        vm.serializeAddress(o, "treasury", treasury);
        vm.serializeAddress(o, "sponsorSigner", sponsorSigner);
        vm.serializeAddress(o, "zone", c.zone);
        vm.serializeAddress(o, "router", c.router);
        vm.serializeAddress(o, "feed", c.feed);
        string memory json = vm.serializeAddress(o, "qusdc", c.qusdc);
        vm.writeJson(json, "deployments/testnet.json");
        console2.log("written deployments/testnet.json");
    }
}
