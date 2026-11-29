// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test, console2} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {CheckoutSpike, IRouter, IZone, IFeed} from "../src/CheckoutSpike.sol";
import {WebAuthnAccountSpike} from "../src/WebAuthnAccountSpike.sol";

interface IZoneNft {
    function ownerOf(uint256 id) external view returns (address);
    function transferFrom(address from, address to, uint256 id) external;
    function transferDomainByName(address from, address to, string calldata label, string calldata parent) external;
    function domainOwnerByName(string calldata label, string calldata parent) external view returns (address);
}

/// Can a `.qie` name be owned by a contract account, and does paying the name then pay that account?
contract NameOwnershipForkTest is Test {
    IERC20 constant QUSDC = IERC20(0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5);
    IRouter constant ROUTER = IRouter(0x08cd2e72e156D8563B4351eb4065C262A9f553Ef);
    IZoneNft constant ZONE = IZoneNft(0x9aab56e7727af53A3131985BFB16d845319b7bdc);
    IFeed constant FEED = IFeed(0x3Bc617cF3A4Bb77003e4c556B87b13D556903D17);
    string constant NAME = "anish";

    function test_name_moves_to_a_contract_account_and_payments_follow() public {
        vm.createSelectFork("qie");
        CheckoutSpike checkout = new CheckoutSpike(QUSDC, ROUTER, IZone(address(ZONE)), FEED, makeAddr("treasury"), 100, 1500, 48 hours);
        address holder = ZONE.domainOwnerByName(NAME, "qie");
        uint256 id = uint256(keccak256(abi.encodePacked("qie", NAME)));
        assertEq(ZONE.ownerOf(id), holder, "token id is keccak(parent, label)");

        // a contract account (the passkey account from the other experiment; its key does not matter here)
        WebAuthnAccountSpike acct = new WebAuthnAccountSpike(bytes32(uint256(1)), bytes32(uint256(2)), sha256("localhost"));

        // the current holder moves the name to the contract account, as any token owner can
        vm.prank(holder);
        ZONE.transferFrom(holder, address(acct), id);
        assertEq(ZONE.domainOwnerByName(NAME, "qie"), address(acct), "the name now resolves to the contract account");

        // paying the name now pays the contract account
        address payer = makeAddr("payer");
        vm.deal(payer, 100 ether);
        vm.prank(payer);
        checkout.payNative{value: 10 ether}(NAME, address(acct), keccak256("tip"), "");
        assertEq(address(acct).balance, 9.9 ether);

        // a payment prepared for the old holder is refused, so a transfer can never silently redirect money
        vm.prank(payer);
        vm.expectRevert(abi.encodeWithSelector(CheckoutSpike.PayeeChanged.selector, address(acct)));
        checkout.payNative{value: 1 ether}(NAME, holder, keccak256("tip"), "");
    }

    function test_safe_transfer_to_a_contract_without_a_receiver_hook_fails() public {
        vm.createSelectFork("qie");
        address holder = ZONE.domainOwnerByName(NAME, "qie");
        WebAuthnAccountSpike acct = new WebAuthnAccountSpike(bytes32(uint256(1)), bytes32(uint256(2)), sha256("localhost"));
        vm.prank(holder);
        vm.expectRevert(); // the registry's own "transfer by name" uses the safe form, which needs a receiver hook
        ZONE.transferDomainByName(holder, address(acct), NAME, "qie");
    }
}
