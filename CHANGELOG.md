# Changelog

All notable changes to the web apps built from this repository are listed here, newest first.

Entries are grouped by the month the change was merged into `main`, with a link to its pull request. Each deployment includes every change merged before it.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## 2026-12

### Added
- WalletConnect requests are reviewed before approval: decoded permits and orders, Bitcoin PSBT inputs and outputs, and Tron, Solana, Stellar, XRPL and Hedera transactions, with warnings and an "I understand" step for dangerous requests ([#83](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/83)).
- GPL-3.0-only license, with an exception for the WalletConnect / Reown SDK and BugfenderSDK ([#87](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/87)).
- Error reports from the browser are now opt-in: the app asks once whether to send crash and error reports, and Sentry starts in the browser only after the user agrees. For users who agreed it then starts as the page loads, so startup and storage errors are reported too. A Settings switch changes the choice later, and Delete all data clears it ([#88](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/88)). Removed again in [#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104).
- Security policy (`SECURITY.md`) describing how the app protects keys and funds and how to report a vulnerability privately ([#88](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/88)).
- Bug bounty in the README: scope, rules, rewards (at least $100 for a critical issue that can lose user funds), disclosure and safe harbor ([#88](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/88)).
- Issue templates for bug reports, feature requests and general issues, with a guide to reporting issues in the README ([#88](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/88)).

### Changed
- A released page writes nothing to the console of the browser ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- BugfenderSDK, which is no longer part of the app, removed from the exception in the license ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- Bug bounty rewards are set by severity: $100 critical, $50 high, $20 medium, nothing for low. Issues that need a rare condition (an approved malicious dApp, a dishonest third party, someone with access to the device, an uncommon setup) are rated Low; an issue is rewarded once; rewards are paid in stablecoins. Applies to reports from 18 December 2026 ([#94](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/94)).
- The license exception for the WalletConnect / Reown SDK names exactly the packages it covers ([#88](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/88)).
- Sentry and logging documentation ([#85](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/85)).

### Removed
- Error reports (Sentry), Google Analytics and the usage statistics of WalletConnect. WalletConnect's server also no longer gets readable details of a request beside the encrypted message. The app has no tracking service any more; what earlier versions kept in the browser for them is deleted when the app opens ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- The Support ID on the contact and error pages: it only served to find error reports ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).

### Fixed
- The OTC page names kimelexchange.com as the provider and links to its terms and risk disclosure ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- An address that consists of zeros only is refused as a receiver on EVM networks, Tron, Solana, Stellar, TON and Aptos ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- A swap on an EVM network is never signed with a higher gas limit than the one behind the confirmed fee; if that is too tight, nothing is sent and the page asks for the new fee ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- Restoring a backup: a token is recognised by its contract, a wallet that is in it twice comes back once, with the coins and addresses of both copies, and every wallet keeps its keys ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- Restoring a backup: two wallets that have one id in the backup are picked and restored one by one, also when one of them, or another wallet with that id, is already in the app ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- A wallet without keys gets them back at sign-in when the storage of an older version still has them ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- The confirm page of a swap pays only the order it shows; when another payment was opened meanwhile, it asks to press Next again ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- A payment a connected site asks for on an EVM network or Tezos costs at most 10 % more than the highest fee on the screen (Tezos: at least 0.0001 XTZ more is allowed), otherwise nothing is signed. A tip that is higher than the one on the screen stays when it fits into this limit, otherwise it is lowered, never below the one on the screen. On rollups the limit includes the L1 data fee at the moment of signing. Without a fee on the screen there is nothing to compare ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- "Add to batch" adds a payment once, also when it is pressed twice ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- A payment of a wallet that was deleted meanwhile is not sent ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- Connected sites on Hedera, Solana, TON and EVM networks: more requests are refused or need "I understand" ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- Connected sites: a request that cannot be read is shown as such and can only be rejected ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- A Bitcoin address that the wallet lists by itself is no longer offered for deletion, because it came back with the next refresh. One that was typed in can be deleted as before ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- "Copy Private Key" works for every Bitcoin address of the wallet, also for those it added later ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- A copied Filecoin key always has its 64 characters, also in a wallet that an older version made ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- Connected sites, Stellar: a pool deposit or withdrawal shows its two amounts, the price range and the least that is paid out, and names the coins when the request does; otherwise it needs "I understand" ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- Connected sites, EVM networks: the network fee on Polygon is worked out from the base fee of the newest block ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- Connected sites, Tron: an approval on an unknown contract says that it can be for an NFT ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- Connected sites, XRP: token amounts are read as decimal numbers only and shown in plain digits ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- Bitcoin, Litecoin and Lightning: addresses of a SegWit version that is not in use yet are refused ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- Solana: a received token that keeps a fee shows the amount that arrived ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- Connected sites get a short sentence when something fails, without technical details ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- A token payment on EVM networks, Tron and TON that the token contract refused is shown as failed when that is certain. A TON payment without an answer stays "pending" ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- Private keys for Tron and Filecoin must be complete: 64 hex characters. A Filecoin key that an older version showed without its zeros gets a message that says how to complete it ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- BNB Smart Chain and Ethereum: only a text with the form of a name is looked up ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- Unstaking from Maple says that the coins come later ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- Tron: an approval that takes longer than the wait says "Approval not confirmed", not "failed" ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- Restoring wallets from the device or a backup brings back addresses with an own path. The message counts the wallets that cannot come back (when restoring from the device their keys stay there) ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- The Home page names the addresses of the open wallet that did not come back after a restore, all of them with their network, until the user closes the list. It also says where to switch the extra EVM, SOL and TRX addresses on again. A Bitcoin address added as the next one of its row comes back too ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- TON: the fee of the first payment of a wallet is worked out with what setting the wallet up costs, also for a request of a connected site ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- A Bitcoin wallet lists the next 20 addresses after every used one (up to 500 for receiving and 500 for change), also when the user added an address with a much higher number by hand. Before, money received on the addresses from no. 20 on was not shown then ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- Lightning: the history lists Bitcoin payments only ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- Updating the old storage never replaces wallets that were made since ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- Two tabs that update the old storage at the same time no longer disturb each other, and a repair of the storage at sign-in starts from the old storage only ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- After the lock no copy of the keys stays in memory ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- The browser is asked to keep the wallet data for good ([#104](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/104)).
- Coin names, icons and order updated by a catalog sync are no longer reverted by a balance refresh that started earlier ([#88](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/88)).
- Errors from browser extensions that Safari reports as `webkit-masked-url://hidden/` are no longer reported as app errors ([#88](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/88)).
- Google Drive backup keeps every wallet: backing up from the web wallet or another device no longer replaces a different wallet that has the same name, such as "Main Wallet". Entries now match on the wallet's client ID ([#91](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/91)).

### Security
- A hidden wallet's pages, including its recovery phrase, no longer render when reached from browser history or a bookmark, and a hidden wallet can't be edited or deleted until it is revealed with its secret code ([#91](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/91)).
- Bitcoin private keys are no longer included in the UTXO and transaction-details requests sent to our backend when the Electrum servers can't be reached ([#91](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/91)).
- WalletConnect reviews show more of what a request does: permit amounts come only from the signed fields; Solana requests show SOL that funds new accounts, closed token accounts and burns, and flag other System instructions for the wallet; Bitcoin PSBTs show the network fee and flag a missing or unverifiable input amount or a fee above both 10% of the inputs and 10,000 sats; EVM transactions show the gas limit, say when the network fee is set by the wallet at signing, and warn about an unusually high gas limit ([#91](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/91)).
- Logs are scrubbed of more key formats before they are sent, including Solana and Stellar secret keys, 128-hex keys, and secrets inside escaped JSON ([#83](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/83)).
- EVM addresses are redacted from error reports and logs, including addresses inside URLs and URL-encoded text ([#88](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/88)).

## 2026-11

### Added
- Batch transaction updates: a batch banner on Home, "Add to batch" on supported networks, and WalletConnect batch requests that list each call and flag risky ones ([#79](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/79)).
- Help chat widget ([#78](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/78)).

### Fixed
- Sentry fixes and filters for active issues ([#82](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/82)).
- Batch contract repair ([#81](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/81)).
- Derived key mismatch ([#80](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/80)).

## 2026-10

### Changed
- WalletConnect updates ([#77](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/77)).
- Source maps are no longer generated or uploaded to Sentry ([#72](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/72)).

### Fixed
- Vault issues ([#76](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/76)).
- WalletConnect issues ([#74](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/74)).
- Sentry issue triage ([#71](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/71)).

### Security
- Next.js vulnerabilities ([#75](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/75)).

## 2026-09

### Added
- Encrypted secure-storage vault v2 ([#70](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/70)).
- Zcash ([#69](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/69)).
- Sentry error reporting ([#67](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/67)).

### Changed
- UI URL updates ([#65](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/65)).
- Environment variable cleanup ([#63](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/63)).

### Fixed
- Cardano wallet ([#68](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/68)).

## 2026-08

### Added
- Electrum server connections for Bitcoin ([#64](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/64)).
- Encrypted Google Drive backup and restore ([#35](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/35)).

### Changed
- Swap updates ([#62](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/62)).
- Wallets are identified by client ID instead of list position ([#61](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/61)).

### Fixed
- Build fixes ([#59](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/59)).

### Security
- Vulnerability and crash fixes ([#60](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/60)).

## 2026-07

### Added
- Hidden wallets, revealed only by their secret code ([#58](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/58)).

### Fixed
- Bugfender and coin scan fixes ([#57](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/57)).

## 2026-06

### Added
- Aave staking and address poisoning detection ([#56](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/56)).
- Video tutorials ([#53](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/53)).

### Changed
- Buy crypto opens in a new tab instead of a popup window ([#54](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/54), [#55](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/55)).

## 2026-05

### Added
- Transaction details page ([#51](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/51)).
- Find My Assets with coin sync ([#50](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/50)).

### Fixed
- Hidden transactions ([#52](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/52)).

## 2026-04

### Added
- Invisible Google reCAPTCHA on backend requests ([#49](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/49)).

### Security
- Critical dependency vulnerabilities ([#48](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/48)).

## 2026-03

### Added
- Bitcoin native SegWit, SegWit and legacy addresses ([#47](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/47)).
- Custom RPC URL per chain ([#45](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/45)).

### Changed
- Wallet screen redesign ([#40](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/40)).
- Castor24 USDT removed ([#41](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/41), [#42](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/42), [#43](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/43), [#44](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/44)).
- USDT hidden on 51pegasi ([#39](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/39)).

## 2026-02

### Added
- Bitcoin Lightning through the Breez SDK ([#31](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/31)).
- "Don't show again" option on modals ([#32](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/32)).

### Changed
- Wallet redesign ([#36](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/36)).

### Fixed
- UI issues ([#38](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/38)).

### Security
- Swiper vulnerability ([#37](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/37)).

## 2026-01

### Added
- Advanced fee options ([#30](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/30)).

## 2025-12

### Added
- Limit of five password attempts ([#25](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/25)).

### Security
- Dependency vulnerabilities ([#28](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/28), [#29](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/29)).

## 2025-11

### Added
- EasyBit exchange ([#27](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/27)).
- Searchable dropdown ([#23](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/23)).

### Changed
- Buy crypto page update ([#24](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/24)).
- General code updates ([#22](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/22)).

### Fixed
- Dropdown UI ([#26](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/26)).

## 2025-10

### Changed
- Dynamic sidebar ([#20](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/20)).

### Security
- Dependency vulnerabilities ([#21](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/21)).

## 2025-09

### Added
- EIP-7702 batch transactions ([#17](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/17)).
- Sei ([#19](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/19)).

### Fixed
- EVM issues ([#18](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/18)).

## 2025-07

### Added
- White-label web app ([#13](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/13), [#14](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/14)).
- Associated domains ([#16](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/16)).

### Changed
- Submodule link update ([#15](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/15)).

## 2025-06

### Security
- Dependency vulnerabilities ([#12](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/12)).

## 2025-05

### Added
- White-label support ([#7](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/7)).
- Google site verification ([#3](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/3), [#4](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/4)).

### Security
- Dependency vulnerabilities ([#10](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/10)).

## 2025-04

### Added
- First public release of the source code ([#1](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/1)).

### Fixed
- Cardano issues ([#2](https://github.com/KM-opensource-crypto-wallet/web_wallet/pull/2)).
- Elliptic library vulnerability.
