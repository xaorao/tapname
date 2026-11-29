// SPDX-License-Identifier: MIT
pragma solidity 0.8.23;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "openzeppelin-contracts/contracts/token/ERC20/IERC20.sol";

import {Checkout} from "../src/Checkout.sol";
import {DeployLib} from "../src/DeployLib.sol";
import {Receipts} from "../src/Receipts.sol";
import {IFeed, IRouter, IZone} from "../src/interfaces/IQie.sol";

interface IZoneToken {
    function ownerOf(uint256 id) external view returns (address);
    function transferFrom(address from, address to, uint256 id) external;
    function safeTransferFrom(address from, address to, uint256 id) external;
}

/// @notice Every test runs on a fork of QIE mainnet with the whole product deployed by `DeployLib`,
///         the same code the deploy script runs.
abstract contract Base is Test {
    string internal constant NAME = "anish"; // a real, paid .qie name

    address internal treasury = makeAddr("treasury");
    uint256 internal sponsorKey = uint256(keccak256("sponsor signer"));
    address internal payer = makeAddr("payer");

    DeployLib.Config internal cfg;
    DeployLib.Deployed internal d;
    Checkout internal checkout;
    Receipts internal receipts;
    IERC20 internal qusdc;
    IZone internal zone;
    address internal nameOwner;

    function setUp() public virtual {
        vm.createSelectFork("qie");
        cfg = DeployLib.qieMainnet(treasury, vm.addr(sponsorKey));
        d = DeployLib.deploy(cfg);
        checkout = d.checkout;
        receipts = d.receipts;
        qusdc = IERC20(cfg.qusdc);
        zone = IZone(cfg.zone);
        nameOwner = zone.domainOwnerByName(NAME, "qie");
        assertTrue(nameOwner != address(0), "fixture name must exist");
        vm.deal(payer, 1_000_000 ether);
    }

    function pay(string memory name, address payee, bytes32 ref) internal pure returns (Checkout.Pay memory) {
        return Checkout.Pay({name: name, payee: payee, ref: ref, memoHash: bytes32(0), affiliate: address(0)});
    }

    function nameTokenId(string memory label) internal pure returns (uint256) {
        return uint256(keccak256(abi.encodePacked("qie", label)));
    }

    /// @dev Asserts the checkout holds nothing.
    function assertEmpty() internal view {
        assertEq(address(checkout).balance, 0, "checkout holds QIE");
        assertEq(qusdc.balanceOf(address(checkout)), 0, "checkout holds QUSDC");
    }

    /// @dev Keeps the price feed fresh at the fork's own answer, so tests do not depend on when they run.
    function freshenFeed() internal {
        (uint80 r, int256 a,,, uint80 ar) = IFeed(cfg.feed).latestRoundData();
        vm.mockCall(
            cfg.feed,
            abi.encodeWithSelector(IFeed.latestRoundData.selector),
            abi.encode(r, a, block.timestamp, block.timestamp, ar)
        );
    }
}
