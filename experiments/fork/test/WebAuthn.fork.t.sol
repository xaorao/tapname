// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test, console2} from "forge-std/Test.sol";
import {WebAuthn} from "solady/utils/WebAuthn.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {CheckoutSpike, IRouter, IZone, IFeed} from "../src/CheckoutSpike.sol";
import {WebAuthnAccountSpike} from "../src/WebAuthnAccountSpike.sol";

/// A real passkey, made and used inside Chromium, pays a real `.qie` name on a fork of QIE mainnet,
/// with a relayer paying the gas. Run with: FOUNDRY_PROFILE=p256 forge test --match-contract WebAuthnForkTest -vv
contract WebAuthnForkTest is Test {
    IERC20 constant QUSDC = IERC20(0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5);
    IRouter constant ROUTER = IRouter(0x08cd2e72e156D8563B4351eb4065C262A9f553Ef);
    IZone constant ZONE = IZone(0x9aab56e7727af53A3131985BFB16d845319b7bdc);
    IFeed constant FEED = IFeed(0x3Bc617cF3A4Bb77003e4c556B87b13D556903D17);

    CheckoutSpike checkout;
    address relayer = makeAddr("relayer");
    address owner;
    string constant NAME = "anish";
    bytes32 constant TIP = keccak256("tip");

    struct Fx {
        bytes32 x;
        bytes32 y;
        bytes32 rpIdHash;
        WebAuthn.WebAuthnAuth auth;
    }

    function setUp() public {
        vm.createSelectFork("qie");
        checkout = new CheckoutSpike(QUSDC, ROUTER, ZONE, FEED, makeAddr("treasury"), 100, 1500, 48 hours);
        owner = ZONE.domainOwnerByName(NAME, "qie");
        vm.deal(relayer, 1 ether);
    }

    function _available() internal view returns (bool) {
        (uint256 px, uint256 py) = vm.publicKeyP256(1);
        bytes32 h = sha256("probe");
        (bytes32 r, bytes32 s) = vm.signP256(1, h);
        (bool ok, bytes memory ret) = address(0x100).staticcall(abi.encode(h, r, s, px, py));
        return ok && ret.length == 32;
    }

    /// Ask Chromium to make a passkey and sign `challenge`. Returns what the contract needs.
    function _passkeySign(bytes32 challenge, string memory file) internal returns (Fx memory f) {
        string[] memory cmd = new string[](4);
        (cmd[0], cmd[1], cmd[2], cmd[3]) = ("python3", "tools/passkey.py", vm.toString(challenge), file);
        vm.ffi(cmd);
        string memory j = vm.readFile(file);
        f.x = vm.parseJsonBytes32(j, ".x");
        f.y = vm.parseJsonBytes32(j, ".y");
        f.rpIdHash = vm.parseJsonBytes32(j, ".rpIdHash");
        f.auth = WebAuthn.WebAuthnAuth({
            authenticatorData: vm.parseJsonBytes(j, ".authenticatorData"),
            clientDataJSON: vm.parseJsonString(j, ".clientDataJSON"),
            challengeIndex: vm.parseJsonUint(j, ".challengeIndex"),
            typeIndex: vm.parseJsonUint(j, ".typeIndex"),
            r: vm.parseJsonBytes32(j, ".r"),
            s: vm.parseJsonBytes32(j, ".s")
        });
    }

    function _digest(address acct, address to, uint256 value, bytes memory data, uint256 nonce, uint256 deadline) internal view returns (bytes32) {
        return sha256(abi.encode(block.chainid, acct, to, value, keccak256(data), nonce, deadline));
    }

    function test_real_browser_passkey_pays_a_name_through_a_relayer() public {
        if (!_available()) return vm.skip(true);
        // The account's address is known before it exists, so the passkey can sign for it first.
        address future = vm.computeCreateAddress(address(this), vm.getNonce(address(this)));
        bytes memory data = abi.encodeCall(checkout.payNative, (NAME, owner, TIP, "paid with a passkey"));
        uint256 deadline = block.timestamp + 10 minutes;
        Fx memory f = _passkeySign(_digest(future, address(checkout), 5 ether, data, 0, deadline), "fixtures/pay.json");

        WebAuthnAccountSpike acct = new WebAuthnAccountSpike(f.x, f.y, f.rpIdHash);
        assertEq(address(acct), future);
        vm.deal(address(acct), 50 ether);

        uint256 ownerBefore = owner.balance;
        uint256 relayerBefore = relayer.balance;
        vm.prank(relayer);
        uint256 g = gasleft();
        acct.execute(address(checkout), 5 ether, data, deadline, f.auth);
        console2.log("gas: real passkey payment through a relayer", g - gasleft());
        assertEq(owner.balance - ownerBefore, 4.95 ether, "owner paid in the same transaction");
        assertEq(relayer.balance, relayerBefore, "relayer moved none of its own or the user's money");
        assertEq(address(acct).balance, 45 ether);
        assertEq(checkout.receiptOf(address(acct), TIP), 1, "receipt belongs to the passkey account");

        // replay: the same assertion cannot be used twice
        vm.prank(relayer);
        vm.expectRevert(WebAuthnAccountSpike.BadSignature.selector);
        acct.execute(address(checkout), 5 ether, data, deadline, f.auth);

        // tamper: the relayer cannot change the amount
        WebAuthnAccountSpike acct2 = new WebAuthnAccountSpike(f.x, f.y, f.rpIdHash);
        vm.deal(address(acct2), 50 ether);
        vm.prank(relayer);
        vm.expectRevert(WebAuthnAccountSpike.BadSignature.selector);
        acct2.execute(address(checkout), 50 ether, data, deadline, f.auth);
    }

    function test_passkey_from_another_site_is_refused() public {
        if (!_available()) return vm.skip(true);
        address future = vm.computeCreateAddress(address(this), vm.getNonce(address(this)));
        bytes memory data = "";
        uint256 deadline = block.timestamp + 10 minutes;
        Fx memory f = _passkeySign(_digest(future, relayer, 1 ether, data, 0, deadline), "fixtures/othersite.json");
        // the account is bound to a different site than the one the passkey was made for
        WebAuthnAccountSpike acct = new WebAuthnAccountSpike(f.x, f.y, sha256("example.com"));
        vm.deal(address(acct), 2 ether);
        vm.expectRevert(WebAuthnAccountSpike.WrongSite.selector);
        acct.execute(relayer, 1 ether, data, deadline, f.auth);
    }

    function test_expired_request_is_refused() public {
        if (!_available()) return vm.skip(true);
        address future = vm.computeCreateAddress(address(this), vm.getNonce(address(this)));
        bytes memory data = "";
        uint256 deadline = block.timestamp + 10 minutes;
        Fx memory f = _passkeySign(_digest(future, relayer, 1 ether, data, 0, deadline), "fixtures/expired.json");
        WebAuthnAccountSpike acct = new WebAuthnAccountSpike(f.x, f.y, f.rpIdHash);
        vm.deal(address(acct), 2 ether);
        vm.warp(deadline + 1);
        vm.expectRevert(WebAuthnAccountSpike.Expired.selector);
        acct.execute(relayer, 1 ether, data, deadline, f.auth);
    }
}
