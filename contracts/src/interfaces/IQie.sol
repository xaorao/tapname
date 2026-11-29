// SPDX-License-Identifier: MIT
pragma solidity 0.8.23;

/// @notice The `.qie` name registry (Zone). Labels are lower-case; the top-level name is "qie".
interface IZone {
    function domainExistsByName(string calldata name, string calldata tld) external view returns (bool);
    function domainOwnerByName(string calldata name, string calldata tld) external view returns (address);
}

/// @notice The QIEDEX router (Uniswap V2 shape).
interface IRouter {
    function WETH() external view returns (address);
    function getAmountsIn(uint256 amountOut, address[] calldata path) external view returns (uint256[] memory);
    function swapETHForExactTokens(uint256 amountOut, address[] calldata path, address to, uint256 deadline)
        external
        payable
        returns (uint256[] memory);
}

/// @notice A Chainlink-shaped price feed.
interface IFeed {
    function decimals() external view returns (uint8);
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80);
}
