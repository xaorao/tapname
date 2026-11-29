// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test, console2} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {CheckoutSpike, IRouter, IZone, IFeed} from "../src/CheckoutSpike.sol";

struct UserOperation {
    address sender;
    uint256 nonce;
    bytes initCode;
    bytes callData;
    uint256 callGasLimit;
    uint256 verificationGasLimit;
    uint256 preVerificationGas;
    uint256 maxFeePerGas;
    uint256 maxPriorityFeePerGas;
    bytes paymasterAndData;
    bytes signature;
}

interface IEntryPoint {
    function getUserOpHash(UserOperation calldata op) external view returns (bytes32);
    function handleOps(UserOperation[] calldata ops, address payable beneficiary) external;
}

interface IFactory {
    function createAccount(bytes[] calldata owners, uint256 nonce) external payable returns (address);
    function getAddress(bytes[] calldata owners, uint256 nonce) external view returns (address);
}

interface IWallet {
    function execute(address target, uint256 value, bytes calldata data) external payable;
    function ownerCount() external view returns (uint256);
    function isOwnerPublicKey(bytes32 x, bytes32 y) external view returns (bool);
}

struct WebAuthnAuth {
    bytes authenticatorData;
    string clientDataJSON;
    uint256 challengeIndex;
    uint256 typeIndex;
    uint256 r;
    uint256 s;
}

struct SignatureWrapper {
    uint256 ownerIndex;
    bytes signatureData;
}

/// Does the standard, audited passkey wallet stack run against QIE mainnet state?
/// EntryPoint v0.6 and the Coinbase Smart Wallet are placed at their usual addresses using the exact code
/// deployed on Ethereum, then a real Chromium passkey pays a real .qie name. Our relayer plays the bundler.
/// Run with: FOUNDRY_PROFILE=p256 forge test --match-contract Standard4337ForkTest -vv
contract Standard4337ForkTest is Test {
    IEntryPoint constant EP = IEntryPoint(0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789);
    IFactory constant FACTORY = IFactory(0x0BA5ED0c6AA8c49038F819E587E2633c4A9F428a);
    address constant IMPL = 0x000100abaad02f1cfC8Bbe32bD5a564817339E72;
    IERC20 constant QUSDC = IERC20(0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5);
    IRouter constant ROUTER = IRouter(0x08cd2e72e156D8563B4351eb4065C262A9f553Ef);
    IZone constant ZONE = IZone(0x9aab56e7727af53A3131985BFB16d845319b7bdc);
    IFeed constant FEED = IFeed(0x3Bc617cF3A4Bb77003e4c556B87b13D556903D17);
    string constant NAME = "anish";

    function _code(string memory f) internal view returns (bytes memory) {
        return vm.parseBytes(vm.trim(vm.readFile(string.concat("fixtures/code/", f, ".hex"))));
    }

    function _available() internal view returns (bool) {
        (uint256 px, uint256 py) = vm.publicKeyP256(1);
        bytes32 h = sha256("probe");
        (bytes32 r, bytes32 s) = vm.signP256(1, h);
        (bool ok, bytes memory ret) = address(0x100).staticcall(abi.encode(h, r, s, px, py));
        return ok && ret.length == 32;
    }

    CheckoutSpike checkout;
    address nameOwner;
    address payable relayer;
    bytes32 kx;
    bytes32 ky;
    address wallet;

    function _ffi(string memory a, string memory b, string memory c) internal {
        string[] memory cmd = new string[](4);
        (cmd[0], cmd[1], cmd[2], cmd[3]) = ("node", a, b, c);
        vm.ffi(cmd);
    }

    function _sign(bytes32 opHash) internal returns (bytes memory) {
        _ffi("tools/passkey2.js", vm.toString(opHash), "fixtures/std-sig.json");
        string memory sj = vm.readFile("fixtures/std-sig.json");
        WebAuthnAuth memory auth = WebAuthnAuth({
            authenticatorData: vm.parseJsonBytes(sj, ".authenticatorData"),
            clientDataJSON: vm.parseJsonString(sj, ".clientDataJSON"),
            challengeIndex: vm.parseJsonUint(sj, ".challengeIndex"),
            typeIndex: vm.parseJsonUint(sj, ".typeIndex"),
            r: uint256(vm.parseJsonBytes32(sj, ".r")),
            s: uint256(vm.parseJsonBytes32(sj, ".s"))
        });
        return abi.encode(SignatureWrapper({ownerIndex: 0, signatureData: abi.encode(auth)}));
    }

    function _owners() internal view returns (bytes[] memory owners) {
        owners = new bytes[](1);
        owners[0] = abi.encode(kx, ky);
    }

    function _op() internal view returns (UserOperation memory op) {
        op.sender = wallet;
        op.initCode = abi.encodePacked(address(FACTORY), abi.encodeCall(IFactory.createAccount, (_owners(), 0)));
        op.callData = abi.encodeCall(
            IWallet.execute,
            (address(checkout), 5 ether, abi.encodeCall(checkout.payNative, (NAME, nameOwner, keccak256("tip"), "standard wallet")))
        );
        op.callGasLimit = 600_000;
        op.verificationGasLimit = 1_500_000;
        op.preVerificationGas = 60_000;
        op.maxFeePerGas = 2 gwei;
        op.maxPriorityFeePerGas = 1 gwei;
    }

    function test_standard_wallet_stack_pays_a_name_with_a_passkey() public {
        if (!_available()) return vm.skip(true);
        vm.createSelectFork("qie");
        assertEq(address(EP).code.length, 0, "QIE has no EntryPoint yet");
        vm.etch(address(EP), _code("entrypoint06"));
        vm.etch(address(FACTORY), _code("cbfactory"));
        vm.etch(IMPL, _code("cbimpl"));
        vm.etch(0x7fc98430eAEdbb6070B35B39D798725049088348, _code("sendercreator")); // helper the EntryPoint deploys for itself

        checkout = new CheckoutSpike(QUSDC, ROUTER, ZONE, FEED, makeAddr("treasury"), 100, 1500, 48 hours);
        nameOwner = ZONE.domainOwnerByName(NAME, "qie");
        relayer = payable(makeAddr("relayer"));
        vm.deal(relayer, 1 ether);

        // 1. Make the passkey first, so the wallet address can be derived from its public key.
        _ffi("tools/passkey2.js", "create", "fixtures/std-key.json");
        string memory kj = vm.readFile("fixtures/std-key.json");
        (kx, ky) = (vm.parseJsonBytes32(kj, ".x"), vm.parseJsonBytes32(kj, ".y"));
        wallet = FACTORY.getAddress(_owners(), 0);
        vm.deal(wallet, 50 ether); // money can be sent to the address before the wallet exists

        // 2. One operation creates the wallet and pays the name. 3. The passkey signs its hash.
        UserOperation[] memory ops = new UserOperation[](1);
        ops[0] = _op();
        ops[0].signature = _sign(EP.getUserOpHash(ops[0]));

        // 4. The relayer submits it, as a bundler would.
        uint256 ownerBefore = nameOwner.balance;
        vm.prank(relayer, relayer);
        uint256 g = gasleft();
        EP.handleOps(ops, relayer);
        console2.log("gas: create wallet + pay a name, standard stack", g - gasleft());

        assertGt(wallet.code.length, 0, "wallet created");
        assertTrue(IWallet(wallet).isOwnerPublicKey(kx, ky), "passkey is the owner");
        assertEq(nameOwner.balance - ownerBefore, 4.95 ether, "name owner paid in the same transaction");
        console2.log("wallet paid for its own gas (wei)", 45 ether - wallet.balance);
        console2.log("relayer net (wei, + means repaid more than it spent)", relayer.balance);
        assertEq(checkout.receiptOf(wallet, keccak256("tip")), 1);
    }
}
