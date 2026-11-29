import { parseAbi } from "viem";

const PAY = "(string name, address payee, bytes32 ref, bytes32 memoHash, address affiliate)";
const USER_OP =
  "(address sender, uint256 nonce, bytes initCode, bytes callData, uint256 callGasLimit, uint256 verificationGasLimit, uint256 preVerificationGas, uint256 maxFeePerGas, uint256 maxPriorityFeePerGas, bytes paymasterAndData, bytes signature)";

export const checkoutAbi = parseAbi([
  `function payNative(${PAY} p) payable returns (uint256 id)`,
  `function payQusdc(${PAY} p, uint256 amount) returns (uint256 id)`,
  `function paySwap(${PAY} p, uint256 amount) payable returns (uint256 id)`,
  "function setTerms(bytes32 ref, uint16 affiliateBps, (address to, uint16 bps)[] shares)",
  "function termsOf(address payee, bytes32 ref) view returns ((uint16 affiliateBps, (address to, uint16 bps)[] shares))",
  "function resolve(string name) view returns (address owner)",
  "function swapQuote(uint256 amount) view returns (uint256 fair, uint256 quoted)",
  "function feeBps() view returns (uint256)",
  "function maxSwap() view returns (uint256)",
  "function treasury() view returns (address)",
  "event Shared(uint256 indexed receiptId, address indexed to, address token, uint256 amount, bool affiliate)",
  "error NameNotFound()",
  "error PayeeChanged(address resolved)",
  "error BadPayee()",
  "error Zero()",
  "error SwapTooLarge(uint256 amount, uint256 max)",
  "error FeedStale(uint256 updatedAt)",
  "error FeedBad()",
  "error TooExpensive(uint256 fair, uint256 quoted)",
  "error ValueTooLow(uint256 needed)",
  "error SendFailed(address to)",
]);

export const receiptsAbi = parseAbi([
  "function count() view returns (uint256)",
  "function get(uint256 id) view returns ((address source, address payer, address payee, address token, uint128 amount, uint128 fee, uint64 time, bytes32 ref))",
  "function latest(address source, address payer, bytes32 ref) view returns (uint256)",
  "function hasPaid(address source, address payer, bytes32 ref) view returns (bool)",
  "function receivedCount(address source, address payee) view returns (uint256)",
  "event Recorded(uint256 indexed id, address indexed source, address indexed payer, address payee, address token, uint256 amount, uint256 fee, bytes32 ref, bytes32 memoHash)",
]);

export const streamsAbi = parseAbi([
  "function open(address payee, uint40 start, uint40 end, bytes32 ref) payable returns (uint256 id)",
  "function claim(uint256 id)",
  "function stop(uint256 id)",
  "function withdraw()",
  "function withdrawTo(address to)",
  "function get(uint256 id) view returns ((address sender, address payee, uint128 total, uint128 paid, uint40 start, uint40 end, bool stopped, bytes32 ref))",
  "function earned(uint256 id) view returns (uint256)",
  "function claimable(uint256 id) view returns (uint256)",
  "function owed(address) view returns (uint256)",
  "function count() view returns (uint256)",
  "event Opened(uint256 indexed id, address indexed sender, address indexed payee, uint256 total, uint40 start, uint40 end, bytes32 ref)",
  "event Claimed(uint256 indexed id, uint256 toPayee, uint256 fee, uint256 receiptId)",
  "event Stopped(uint256 indexed id, uint256 earned, uint256 returned)",
]);

export const campaignsAbi = parseAbi([
  "function create(uint128 goal, uint40 endsAt, bytes32 ref) returns (uint256 id)",
  "function pledge(uint256 id) payable",
  "function cancel(uint256 id)",
  "function settle(uint256 id, address backer)",
  "function settleMany(uint256 id, address[] backers)",
  "function refund(uint256 id, address backer)",
  "function withdraw()",
  "function withdrawTo(address to)",
  "function get(uint256 id) view returns ((address creator, bool cancelled, uint40 endsAt, uint128 goal, uint128 raised, uint32 backers, bytes32 ref))",
  "function outcome(uint256 id) view returns (uint8)",
  "function pledged(uint256 id, address backer) view returns (uint256)",
  "function owed(address) view returns (uint256)",
  "function count() view returns (uint256)",
  "event Created(uint256 indexed id, address indexed creator, uint256 goal, uint40 endsAt, bytes32 ref)",
  "event Pledged(uint256 indexed id, address indexed backer, uint256 amount, uint256 raised)",
  "event Cancelled(uint256 indexed id)",
  "event Settled(uint256 indexed id, address indexed backer, uint256 toCreator, uint256 fee, uint256 receiptId)",
  "event Refunded(uint256 indexed id, address indexed backer, uint256 amount)",
]);

export const escrowAbi = parseAbi([
  "function open(address seller, bytes32 ref, bytes32 memoHash, uint40 cancelBy, uint40 releaseAt, uint40 expiresAt) payable returns (uint256 id)",
  "function release(uint256 id)",
  "function claim(uint256 id)",
  "function cancel(uint256 id)",
  "function refund(uint256 id)",
  "function expire(uint256 id)",
  "function withdraw()",
  "function withdrawTo(address to)",
  "function get(uint256 id) view returns ((address buyer, address seller, uint128 amount, uint8 state, uint40 cancelBy, uint40 releaseAt, uint40 expiresAt, bytes32 ref))",
  "function count() view returns (uint256)",
  "function owed(address) view returns (uint256)",
  "event Opened(uint256 indexed id, address indexed buyer, address indexed seller, uint256 amount, uint40 cancelBy, uint40 releaseAt, uint40 expiresAt, bytes32 ref, bytes32 memoHash)",
  "event Released(uint256 indexed id, address indexed by, uint256 toSeller, uint256 fee, uint256 receiptId)",
  "event Refunded(uint256 indexed id, address indexed by, uint256 amount)",
  "error TooLateToCancel(uint256 cancelBy)",
  "error TooEarly(uint256 notBefore)",
  "error NotOpen(uint256 id)",
  "error NotBuyer()",
  "error NotSeller()",
  "error NoClaim()",
  "error BadClocks()",
  "error BadSeller()",
]);

export const zoneAbi = parseAbi([
  "function domainExistsByName(string name, string tld) view returns (bool)",
  "function domainOwnerByName(string name, string tld) view returns (address)",
  "function ownerOf(uint256 id) view returns (address)",
  "function balanceOf(address owner) view returns (uint256)",
]);

export const feedAbi = parseAbi([
  "function latestRoundData() view returns (uint80, int256, uint256, uint256, uint80)",
  "function decimals() view returns (uint8)",
]);

export const erc20Abi = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function transfer(address to, uint256 amount) returns (bool)",
]);

export const factoryAbi = parseAbi([
  "function createAccount(bytes[] owners, uint256 nonce) payable returns (address account)",
  "function getAddress(bytes[] owners, uint256 nonce) view returns (address)",
  "event AccountCreated(address indexed account, bytes[] owners, uint256 nonce)",
]);

export const walletAbi = parseAbi([
  "function execute(address target, uint256 value, bytes data) payable",
  "function executeBatch((address target, uint256 value, bytes data)[] calls) payable",
  "function addOwnerPublicKey(bytes32 x, bytes32 y)",
  "function addOwnerAddress(address owner)",
  "function removeOwnerAtIndex(uint256 index, bytes owner)",
  "function removeLastOwner(uint256 index, bytes owner)",
  "function ownerAtIndex(uint256 index) view returns (bytes)",
  "function ownerCount() view returns (uint256)",
  "function nextOwnerIndex() view returns (uint256)",
  "function removedOwnersCount() view returns (uint256)",
  "function isOwnerPublicKey(bytes32 x, bytes32 y) view returns (bool)",
  "function isOwnerAddress(address account) view returns (bool)",
  "function entryPoint() view returns (address)",
]);

export const entryPointAbi = parseAbi([
  `function handleOps(${USER_OP}[] ops, address beneficiary)`,
  `function getUserOpHash(${USER_OP} userOp) view returns (bytes32)`,
  `function simulateValidation(${USER_OP} userOp)`,
  "function getNonce(address sender, uint192 key) view returns (uint256)",
  "function balanceOf(address account) view returns (uint256)",
  "event UserOperationEvent(bytes32 indexed userOpHash, address indexed sender, address indexed paymaster, uint256 nonce, bool success, uint256 actualGasCost, uint256 actualGasUsed)",
  "event UserOperationRevertReason(bytes32 indexed userOpHash, address indexed sender, uint256 nonce, bytes revertReason)",
  "error FailedOp(uint256 opIndex, string reason)",
  "error ValidationResult((uint256 preOpGas, uint256 prefund, bool sigFailed, uint48 validAfter, uint48 validUntil, bytes paymasterContext) returnInfo, (uint256 stake, uint256 unstakeDelaySec) senderInfo, (uint256 stake, uint256 unstakeDelaySec) factoryInfo, (uint256 stake, uint256 unstakeDelaySec) paymasterInfo)",
]);

export const paymasterAbi = parseAbi([
  `function getHash(${USER_OP} userOp, uint48 validUntil, uint48 validAfter) view returns (bytes32)`,
  "function senderNonce(address) view returns (uint256)",
  "function verifyingSigner() view returns (address)",
]);
