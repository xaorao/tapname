// SPDX-License-Identifier: MIT
pragma solidity 0.8.23;

import {Script, console2} from "forge-std/Script.sol";
import {DeployLib} from "../src/DeployLib.sol";

/// @notice Deploys the whole product and writes the addresses to `deployments/<name>.json`.
/// @dev Environment:
///        TREASURY          address that receives the product's cut (fixed forever in the checkout)
///        SPONSOR_SIGNER    address whose signature approves gas sponsorship
///        SPONSOR_DEPOSIT   wei to deposit for gas sponsorship (optional, default 0)
///        DEPLOYMENT_NAME   file name under deployments/ (optional, default the chain id)
///      Run with `--private-key` or a keystore; the key is never read from a file in the repository.
contract Deploy is Script {
    function run() external {
        address treasury = vm.envAddress("TREASURY");
        address sponsorSigner = vm.envAddress("SPONSOR_SIGNER");
        uint256 deposit = vm.envOr("SPONSOR_DEPOSIT", uint256(0));
        string memory name = vm.envOr("DEPLOYMENT_NAME", vm.toString(block.chainid));

        // These addresses exist only on QIE mainnet. Local runs use a copy of it, which has the same chain id.
        require(block.chainid == 1990, "Deploy: QIE mainnet (chain 1990) only; use DeployTestnet for testnet");
        require(sponsorSigner != address(0), "Deploy: SPONSOR_SIGNER is zero");
        // The treasury is fixed forever and is paid inside every checkout payment. If it could not take money,
        // every payment would fail and nothing could repair it. An ordinary wallet always can.
        require(uint160(treasury) > 0xffff, "Deploy: TREASURY is zero or a built-in address");
        require(treasury.code.length == 0, "Deploy: TREASURY must be an ordinary wallet, not a contract");
        DeployLib.Config memory c = DeployLib.qieMainnet(treasury, sponsorSigner);

        vm.startBroadcast();
        DeployLib.Deployed memory d = DeployLib.deploy(c);
        if (deposit > 0) d.paymaster.deposit{value: deposit}();
        vm.stopBroadcast();

        string memory o = "deployment";
        vm.serializeUint(o, "chainId", block.chainid);
        vm.serializeUint(o, "block", block.number);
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
        string memory path = string.concat("deployments/", name, ".json");
        vm.writeJson(json, path);
        console2.log("written", path);
    }
}
