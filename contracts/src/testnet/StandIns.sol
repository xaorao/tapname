// SPDX-License-Identifier: MIT
pragma solidity 0.8.23;

/// @dev Stand-ins for the four QIE mainnet pieces that QIE testnet (chain 1983) does not have: the `.qie` name
///      registry, QUSDC, the QIEDEX router and the QIE price feed. Each copies only the functions the product calls,
///      with the same shapes, so the product's own contracts run unchanged against them. They refuse to be deployed
///      on any chain but testnet and the local test engine. Nothing here is ever used on mainnet.

error OnlyTestnet();

abstract contract TestnetOnly {
    constructor() {
        if (block.chainid != 1983 && block.chainid != 31337) revert OnlyTestnet();
    }
}

/// @notice A `.qie` name registry for testnet. Anyone may take a name nobody holds; the holder can pass it on.
contract TestZone is TestnetOnly {
    mapping(uint256 id => address) private _owner;
    mapping(address => uint256) public balanceOf;

    event Registered(string name, address indexed owner);
    event Transfer(address indexed from, address indexed to, uint256 indexed id);

    error Taken();
    error NotHolder();
    error BadName();

    constructor(string[] memory names, address[] memory owners) {
        for (uint256 i; i < names.length; ++i) _set(names[i], owners[i]);
    }

    /// @notice The same token id as the mainnet registry: keccak256("qie" ++ label).
    function idOf(string memory name) public pure returns (uint256) {
        return uint256(keccak256(abi.encodePacked("qie", name)));
    }

    function register(string calldata name) external {
        bytes memory b = bytes(name);
        if (b.length == 0 || b.length > 40) revert BadName();
        for (uint256 i; i < b.length; ++i) {
            bytes1 c = b[i];
            if (!((c >= 0x61 && c <= 0x7a) || (c >= 0x30 && c <= 0x39) || c == 0x2d)) revert BadName();
        }
        if (_owner[idOf(name)] != address(0)) revert Taken();
        _set(name, msg.sender);
    }

    function transfer(string calldata name, address to) external {
        uint256 id = idOf(name);
        if (_owner[id] != msg.sender || to == address(0)) revert NotHolder();
        --balanceOf[msg.sender];
        ++balanceOf[to];
        _owner[id] = to;
        emit Transfer(msg.sender, to, id);
    }

    function domainExistsByName(string calldata name, string calldata tld) external view returns (bool) {
        return keccak256(bytes(tld)) == keccak256("qie") && _owner[idOf(name)] != address(0);
    }

    function domainOwnerByName(string calldata name, string calldata tld) external view returns (address) {
        return keccak256(bytes(tld)) == keccak256("qie") ? _owner[idOf(name)] : address(0);
    }

    function ownerOf(uint256 id) external view returns (address) {
        return _owner[id];
    }

    function _set(string memory name, address owner) private {
        uint256 id = idOf(name);
        _owner[id] = owner;
        ++balanceOf[owner];
        emit Registered(name, owner);
        emit Transfer(address(0), owner, id);
    }
}

/// @notice QUSDC for testnet: a plain token with 6 decimals. Anyone may mint test units to themselves.
contract TestQusdc is TestnetOnly {
    string public constant name = "QUSDC (testnet stand-in)";
    string public constant symbol = "QUSDC";
    uint8 public constant decimals = 6;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    function mint(address to, uint256 amount) external {
        totalSupply += amount;
        balanceOf[to] += amount;
        emit Transfer(address(0), to, amount);
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        _move(msg.sender, to, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 a = allowance[from][msg.sender];
        if (a != type(uint256).max) {
            require(a >= amount, "allowance");
            allowance[from][msg.sender] = a - amount;
        }
        _move(from, to, amount);
        return true;
    }

    function _move(address from, address to, uint256 amount) private {
        require(balanceOf[from] >= amount, "balance");
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        emit Transfer(from, to, amount);
    }
}

/// @notice A QIE/USD price feed for testnet: a fixed price with 8 decimals, always fresh.
contract TestFeed is TestnetOnly {
    int256 public immutable answer;

    constructor(int256 answer_) {
        answer = answer_;
    }

    function decimals() external pure returns (uint8) {
        return 8;
    }

    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        return (1, answer, block.timestamp, block.timestamp, 1);
    }
}

/// @notice The QIEDEX router for testnet: sells QUSDC for QIE at the feed's price plus the usual 0.3%.
contract TestRouter is TestnetOnly {
    TestFeed public immutable feed;
    TestQusdc public immutable qusdc;
    /// @notice Stands in for wrapped QIE. Only used as the first step of the path, as on mainnet.
    address public immutable WETH = address(uint160(uint256(keccak256("testnet wrapped QIE"))));

    error BadPath();
    error TooLittle(uint256 needed);
    error Expired();

    constructor(TestFeed feed_, TestQusdc qusdc_) {
        feed = feed_;
        qusdc = qusdc_;
    }

    /// @dev QIE wei for `amountOut` QUSDC units: amountOut * 1e12 * 1e8 / price, plus 0.3%, rounded up.
    function _in(uint256 amountOut) private view returns (uint256) {
        uint256 fair = amountOut * 1e20 / uint256(feed.answer());
        return fair * 1000 / 997 + 1;
    }

    function _check(address[] calldata path) private view {
        if (path.length != 2 || path[0] != WETH || path[1] != address(qusdc)) revert BadPath();
    }

    function getAmountsIn(uint256 amountOut, address[] calldata path) external view returns (uint256[] memory a) {
        _check(path);
        a = new uint256[](2);
        (a[0], a[1]) = (_in(amountOut), amountOut);
    }

    function getAmountsOut(uint256 amountIn, address[] calldata path) external view returns (uint256[] memory a) {
        _check(path);
        a = new uint256[](2);
        (a[0], a[1]) = (amountIn, amountIn * uint256(feed.answer()) * 997 / 1000 / 1e20);
    }

    function swapETHForExactTokens(uint256 amountOut, address[] calldata path, address to, uint256 deadline)
        external
        payable
        returns (uint256[] memory a)
    {
        _check(path);
        if (block.timestamp > deadline) revert Expired();
        uint256 need = _in(amountOut);
        if (msg.value < need) revert TooLittle(need);
        qusdc.mint(to, amountOut);
        if (msg.value > need) {
            (bool ok,) = msg.sender.call{value: msg.value - need}("");
            require(ok, "refund");
        }
        a = new uint256[](2);
        (a[0], a[1]) = (need, amountOut);
    }
}
