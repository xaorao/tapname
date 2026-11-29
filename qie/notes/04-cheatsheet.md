# QIE cheat sheet

Everything needed to start coding, on one page. All addresses are QIE mainnet (chain 1990).

## Network

```
Mainnet   chain 1990 (0x7c6)   RPC https://rpc1mainnet.qie.digital  (rpc1..rpc5)
          explorer https://mainnet.qie.digital     Cosmos chain id qie_1990-1
Testnet   chain 1983 (0x7bf)   RPC https://rpc4testnet.qie.digital  (rpc5 also works)
          explorer https://testnet.qie.digital     faucet https://www.qie.digital/faucet
Currency  QIE, 18 decimals. Cosmos unit aqie (1 QIE = 10^18 aqie)
```

## Compiler

QIE runs **Shanghai** rules. Newer opcodes are rejected. Set `evm_version = "shanghai"` (Foundry) or `evmVersion: "shanghai"` (Hardhat). Test on a fork of mainnet: testnet has no name registry, QUSDC or exchange.

## Hardhat

```js
networks: {
  qie:        { url: "https://rpc1mainnet.qie.digital", chainId: 1990, accounts: [KEY] },
  qieTestnet: { url: "https://rpc4testnet.qie.digital", chainId: 1983, accounts: [KEY] },
}
```

## Foundry

```
forge create … --rpc-url https://rpc1mainnet.qie.digital
cast call <addr> "latestRoundData()(uint80,int256,uint256,uint256,uint80)" --rpc-url https://rpc1mainnet.qie.digital
```

## viem

```js
export const qieMainnet = defineChain({
  id: 1990,
  name: "QIE Blockchain Mainnet",
  nativeCurrency: { name: "QIE", symbol: "QIE", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc1mainnet.qie.digital"] } },
  blockExplorers: { default: { name: "QIE Explorer", url: "https://mainnet.qie.digital" } },
});
```

## Wallet detection

```js
window.addEventListener("eip6963:announceProvider", (e) => providers.push(e.detail));
window.dispatchEvent(new Event("eip6963:requestProvider"));
const qie = providers.find((p) => p.info.rdns === "me.qiewallet")?.provider ?? window.qie;
```

## Tokens

| Token | Address | Decimals |
| --- | --- | --- |
| Native QIE in the DEX API | `0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee` | 18 |
| WQIE | `0x0087904D95BEe9E5F24dc8852804b547981A9139` | 18 |
| QUSDC | `0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5` | 6 |
| QUSDC vault (mint and burn) | `0xdc20F1FEe9e03184ddABcce96f01e3C570e43D45` | |
| Wrapped USDC the vault takes (symbol `WUSDC`) | `0xA6d5BadE588699aD37dc29110aca0852575e26cb` | 6 |
| wUSDC.eth | `0x0e93FAcc0a2cfD418403f3AD3EEfB5C8b2dfAec7` | 6 |
| wUSDT.eth | `0xCB7bBC584475dce754a918ccD92FF6E0211f3CEE` | 6 |
| WETH | `0xAC8d365ECc9074a679f75B3E6b2bbF303e466728` | 18 |
| WBNB | `0x9e02ba5dE6d26D5Ca5688Ed3999C6bcF4F3e966E` | 18 |

## QIEDEX

```
Factory  0x8E23128a5511223bE6c0d64106e2D4508C08398C
Router   0x08cd2e72e156D8563B4351eb4065C262A9f553Ef     (Uniswap V2 interface, 0.3% fee)
API      https://api.dex.qie.digital        spec /openapi.json
```

## QIELend

```
Comptroller  0x69a31E3D361C69B37463aa67Ef93067dC760fBD4
cWQIE   0x25A9bD97C90161A622a75A4Fd87ea0e7507324CA
cQUSDC  0x3EcD3b3fa22Cc251301BA78F4Ba014f78B6FE542
cWETH   0x0b8F865dd5E822323F3B45554bdbC8De3715dA60
cWBNB   0xD072cDDc4e8A15EE532F7fB7AC583a3715b5261f
```

## Oracle feeds (Chainlink AggregatorV3, 8 decimals, USD)

```
BTC   0x9E596d809a20A272c788726f592c0d1629755440
ETH   0x4bb7012Fbc79fE4Ae9B664228977b442b385500d
XRP   0x804582B1f8Fea73919e7c737115009f668f97528
SOL   0xe86999c8e6C8eeF71bebd35286bCa674E0AD7b21
BNB   0x775A56117Fdb8b31877E75Ceeb68C96765b031e6
XAUt  0x9aD0199a67588ee293187d26bA1BE61cb07A214c
QIE   0x3Bc617cF3A4Bb77003e4c556B87b13D556903D17
```

## QIE ID

```
Free-name metadata   0x8777d01d509D0eA71FB38F88F79867da558d5018
Paid-name metadata   0xCFBcBCA93c607590b211c81C7DBcdbd7eD6CC6ED
Reverse resolver     0x76ec8ed377cC0d36D1B48027ac7892Ec6799171E
Zone registry        0x9aab56e7727af53A3131985BFB16d845319b7bdc   domainExistsByName(label,"qie"), domainOwnerByName(label,"qie")
Call                 resolveMetadata(string domain, string key) → string     selector 0xb1a84f20
Keys                 evm, qie (legacy), solana, bitcoin, tron
API forward          GET https://sdk-live.qie.digital/api/v1/domains/public/lookup/<name.qie>
API reverse          GET https://sdk-live.qie.digital/api/v1/domains/public/resolution/<0xaddress>
Limit                30 requests a minute per IP, no key
```

## Precompiles

```
0x0000000000000000000000000000000000000100   P-256 signature check (160-byte input: hash, r, s, x, y)
0x0000000000000000000000000000000000000400   Bech32
0x0000000000000000000000000000000000000800   Staking
0x0000000000000000000000000000000000000801   Distribution
0x0000000000000000000000000000000000000802   ICS20 (IBC transfer)
0x0000000000000000000000000000000000000803   Vesting
0x0000000000000000000000000000000000000804   Bank
0x0000000000000000000000000000000000000805   Governance
```

Solidity interfaces: `../repos/qieadmin/QIE-Blockchain/precompiles/<module>/*.sol`.

## Services

| Service | URL |
| --- | --- |
| Docs | https://docs.qie.digital (index at `/llms.txt`, full text at `/llms-full.txt`, MCP at `/~gitbook/mcp`) |
| Wallet MCP | https://mcp.qie.digital/mcp |
| ISO 20022 gateway | https://api.iso.qie.digital |
| Supply and burn | https://mainnet.qie.digital/api/burn-supply |
| Safe | https://safe.qie.digital |
| Bridge | https://bridge.qie.digital |
| QIE ID app | https://id.qie.digital |
| QIE ID partner portal | https://getpass.qie.digital |
| QUSDC reserves | https://reserves.qie.digital |
| QIELend app | https://www.qielend.qie.digital/markets |
| QIEDEX app | https://www.dex.qie.digital |

## SDK installs

```
npm install git+https://github.com/qieadmin/qusdc-sdk.git      # ESM, ethers v6
npm install github:qieadmin/qie-lend-sdk                        # CommonJS, ethers v6
claude mcp add --transport http qie-wallet https://mcp.qie.digital/mcp
```

## Contacts

Support and partner requests: info@qie.digital. Discord: discord.com/invite/8DD4kSHBvr. Telegram: t.me/HovRonQiblockchain.
