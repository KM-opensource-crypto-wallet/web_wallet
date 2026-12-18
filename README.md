This is a [Next.js](https://nextjs.org/) project bootstrapped with [`create-next-app`](https://github.com/vercel/next.js/tree/canary/packages/create-next-app).

## Setup

You need to perform, following steps for different white label app to run on locally. If you not setup and by default open localhost. it will consider as "Dok Wallet" app. 

Run following command on terminal for mac of setup another hosts
```
sudo vi /etc/hosts
```
It will open hosts file in vi editor in the terminal of the mac. 
You need to add another host ``dokwallet_local`` after the localhost.
</br>
</br>
After you edit above hosts. the file "hosts" should look like below.
```
##
# Host Database
#
# localhost is used to configure the loopback interface
# when the system is booting.  Do not change this entry.
##
127.0.0.1       localhost dokwallet_local
255.255.255.255 broadcasthost
::1             localhost


```


## How to add new white label app

You need to update ``hostInfo`` variable in "helper.js" file.
</br>Currently We have following host
```angular2html
const dokWalletInfo = {
  iconFolderName: 'dokwallet',
  appName: 'DOK WALLET',
};

const pegasi51Info = {
  iconFolderName: '51pegasi',
  appName: '51PEGASI',
};

const hostInfo = {
  dokwallet_local: dokWalletInfo,
  ['www.dokwallet.app']: dokWalletInfo,
  ['www.51pegasi.ltd']: pegasi51Info,
  '51pegasi_local': pegasi51Info,
};

```
We have 2 apps dokwallet and 51pegasi. when we add new app add appName and add icon Folder in the assets folder similar to other one. 

## Crypto Provider for buy coins

Whenever we add new WL we need to add provider list for the new WL app in data.js file. Also need to update "allWhiteLabelProviderLists" variable in CryptoProviders page.

## Google Drive Backup & Restore

The backup/restore feature (Settings → Backup Wallets / Restore Wallets) needs the
following server-side environment variables in `.env`:

```bash
# Per-brand Google OAuth clients for NextAuth + Drive appDataFolder access.
# Each brand's client MUST belong to the SAME Google Cloud project as that
# brand's mobile app client, otherwise web cannot see backups created on
# mobile (appDataFolder is per-project). The brand is resolved per-request
# from the Host header (src/whitelabel/serverBrand.js); localhost and
# unknown hosts fall back to DOK.
DOK_WALLET_GOOGLE_WEB_CLIENT_ID=
DOK_WALLET_GOOGLE_WEB_CLIENT_SECRET=
KIML_WALLET_GOOGLE_WEB_CLIENT_ID=
KIML_WALLET_GOOGLE_WEB_CLIENT_SECRET=

# App-wide backup secret mixed into the encryption key together with the
# user's backup password. MUST be identical to the mobile app's
# WALLET_BACKUP_SECRET and must NEVER be rotated — existing backups would
# become unrecoverable.
WALLET_BACKUP_SECRET=

# Standard NextAuth configuration
NEXTAUTH_SECRET=
# Leave NEXTAUTH_URL unset in production (a single value cannot serve both
# brand domains); instead set AUTH_TRUST_HOST=true (automatic on Vercel) so
# the OAuth callback follows the request host. Dev defaults to localhost:3000.
```

Backups are encrypted client-side with AES-256-GCM (`v2-gcm` format, identical to the
mobile app) and stored as `wallet_backup_encrypted.json` in the Drive `appDataFolder`.

## Error reporting and logs (Sentry)

Error reporting uses `@sentry/nextjs`, mirroring the mobile app. All
observability goes through `src/services/logger` (`logger.{debug,info,warn,error}`,
`captureError(err, {tags, extra, level})`, `addBreadcrumb`, `setUserContext`,
`setWhiteLabelContext`); never import `@sentry/*` elsewhere. The shared submodule
imports the same `services/logger` alias, so its API must stay identical to mobile.

- **One Sentry project for every whitelabel.** Each event and log is tagged with
  `whitelabel` (brand name, lowercased), `white_label_id` and `host` (domain).
  The browser tags the domain at init and the brand once `wlData` arrives
  (`AppRouting`); the server tags per request from `app/layout.js` (backend
  lookup by host), and route handlers / `onRequestError` reuse what the layout
  learned for that host (`whitelabel/serverWhiteLabel.js`). No host table:
  adding a whitelabel needs no frontend change.
- **Captured:** uncaught errors and unhandled rejections, the App Router error
  boundaries (`app/error.jsx`, `app/global-error.jsx`), server errors, every
  `console.*` as a Sentry Log, structured logs at the same
  chokepoints as mobile (send, wallet create/import, WalletConnect,
  `dokapi.failed`, `*/rejected` thunks, toasts). `user.id` is the persisted
  `masterClientId`. No tracing, replay or profiling.
- **Redaction:** `scrub.js` removes mnemonics, hex/WIF/xprv keys, sensitive JSON
  keys and axios bodies in `beforeSend` / `beforeBreadcrumb` / `beforeSendLog`.
  Call sites must still not pass addresses or amounts (`tx_hash` is allow-listed).
- **Browser and OS:** detected in the client (`clientDevice.js`, Client Hints
  with a user-agent fallback) and attached as `browser.*` / `os.*` attributes on
  logs and as `browser` / `os` contexts on errors. Sentry could infer them from
  the User-Agent, but only together with IP-address collection, so
  `sendDefaultPii` stays off.
- **Delivery:** events are tunnelled through `/monitoring/` on our own origin so
  ad blockers cannot drop them (`tunnelRoute` in `next.config.js`).

```bash
# Shared by every whitelabel (client and server).
NEXT_PUBLIC_SENTRY_DSN=
# Dev only: send events from `next dev` (default off), show the
# "Send Sentry test event" row in Settings, print SDK internals.
SENTRY_ENABLE_IN_DEV=
SENTRY_DEV_TOOLS=
SENTRY_DEBUG=
```

Source maps are not generated or uploaded (`sourcemaps.disable` in
`next.config.js`), so no Sentry build token is needed.

To verify the pipeline locally run `SENTRY_ENABLE_IN_DEV=true yarn dev`, open
Settings → "Send Sentry test event" and check that the issue and the log arrive
with the whitelabel tags and every secret in the payload shows as `[REDACTED…]`.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.js`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/basic-features/font-optimization) to automatically optimize and load Inter, a custom Google Font.

## Reporting issues

Open a new issue from the [Issues](https://github.com/KM-opensource-crypto-wallet/web_wallet/issues/new/choose) tab and pick the template that fits:

- **Bug report**: something in the web app is not working as expected.
- **Feature request**: an improvement you would like to see in the web app.
- **General issue**: anything else, such as a question about the code or the documentation.

Fill in every field the template asks for. For a bug, that includes the app (DOK Wallet or KIML Wallet), the page address, your browser and device, the steps that lead to the problem, and what you expected.

Never put your recovery phrase, private keys, wallet password or backup file in an issue, a screenshot or a log.

Security problems do not belong in an issue: report them privately as described in [SECURITY.md](./SECURITY.md#reporting-a-vulnerability).

For help with your own wallet, funds or account, contact [DOK Wallet](https://t.me/dokwallet) or [KIML Wallet](https://t.me/kimlwallet) support instead.

## Security

How the web app protects keys and funds, and how to report a vulnerability privately, is described in [SECURITY.md](./SECURITY.md). Valid reports are rewarded by our [bug bounty](#bug-bounty).

## Bug bounty

DOK Wallet (Moreover4u2 Ltd) and KIML Wallet (KIML View Ltd) pay for valid security reports by severity: see [Rewards](#rewards). Report every security issue privately as described in [SECURITY.md](./SECURITY.md#reporting-a-vulnerability), never in a public issue.

### Scope

Everything that DOK Wallet and KIML Wallet run is in scope:

- The iOS and Android apps ([mobile_app](https://github.com/KM-opensource-crypto-wallet/mobile_app)).
- The web wallets at app.dokwallet.com and app.kimlwallet.com ([web_wallet](https://github.com/KM-opensource-crypto-wallet/web_wallet)).
- The shared chain code ([blockchains](https://github.com/KM-opensource-crypto-wallet/blockchains)).
- Our backend APIs and the RPC proxy the apps call.
- Our smart contracts, including the EIP-7702 batch contract (`BatchExecutor`).

We are most interested in issues that could:

- expose a recovery phrase, private key, password or backup;
- move funds or sign a transaction the user did not approve;
- show the user a different transaction from the one that is signed;
- bypass the app lock, the encrypted vault or biometric unlock;
- link a user's addresses or identity in a way our privacy policy does not describe.

### Out of scope

- Issues in third-party services we do not run (for example wallets, dApps, RPC providers or exchanges), unless our code uses them in an unsafe way.
- Attacks that need a rooted or jailbroken device, or malware on the device.
- Social engineering, phishing of our staff or users, and physical attacks.
- Denial of service, spam and rate-limit findings.
- Reports from automated scanners with no working proof of impact.
- Missing best practices with no security impact (for example headers or cookie flags).
- Issues that need one of the rare conditions listed under [Rewards](#rewards) are in scope, but rated Low and not paid.

### Rules

- Test only with wallets and accounts you own. Never access, change or move anyone else's funds or data.
- Use testnets where you can. If you need mainnet, use small amounts.
- Do not degrade our services or other users' experience.
- Give us time to fix the issue before you share it (see Disclosure).

### Rewards

We pay by severity:

| Severity | Reward | What it means                                                                                                                                            |
| -------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Critical | $100   | An attacker can take users' funds or keys in normal use of the app.                                                                                      |
| High     | $50    | An attacker can take funds, but only when the user takes an ordinary step in the app that the attacker cannot force, such as sending or swapping.        |
| Medium   | $20    | Users can lose funds, but not to the attacker (for example to network fees or a locked reserve), or an attacker can link a user's addresses or identity. |
| Low      | $0     | No attacker can trigger it, the impact is small, or it needs one of the rare conditions below.                                                           |

These conditions are rare, so an issue that requires one of them is rated Low, even if funds could be lost:

- the user connects the wallet to a malicious or compromised site or dApp, for example over WalletConnect, and approves its request;
- a third party we rely on is dishonest or compromised: an RPC node, an Electrum server, or an exchange or swap provider;
- someone has access to the user's device, browser, unlocked wallet or other accounts, such as their Google Drive;
- an uncommon setup or action: multisig or shared accounts, hidden wallets with particular settings, restoring an old-format backup, or an unusual combination of settings.

We pay only for a valid, in-scope report that is new to us, and only to the first person who reports it. An issue counts once, however many places it appears: further cases of a reported issue, and gaps in a fix we are already making, are not rewarded again. An issue already fixed in our public repositories, including development branches, when you report it is not new.

We pay in stablecoins, such as USDT and USDC (ERC-20, BEP-20, Base, Arbitrum, Polygon, etc.) to the address you give us, after we have confirmed the report. These rules apply to reports we receive from 18 December 2026.

### Disclosure

Please keep the details private until 30 days after we have released a fix, so users have time to update: fixes reach users through App Store, Google Play and web updates, and many install them late. If we have not released a fix 90 days after your report, you may publish then. With your agreement, we credit you when we publish the fix.

### Safe harbor

If you make a good-faith effort to follow this policy, Moreover4u2 Ltd and KIML View Ltd:

- consider your research authorised;
- will not take legal action against you or ask anyone to, including under computer misuse laws or our terms of service;
- will make it known that you acted under this policy if anyone else takes action against you.

If you are unsure whether something is allowed, ask us at support@dokwallet.com before you test it.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js/) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/deployment) for more details.
