# Security policy and bug bounty

DOK Wallet (Moreover4u2 Ltd) and KIML Wallet (KIML View Ltd) run a bug bounty
program. We pay rewards for valid security reports. This page explains what is
in scope, how to report, and how we protect researchers who follow it.

## Scope

Everything that DOK Wallet and KIML Wallet run is in scope:

- The iOS and Android apps
  ([mobile_app](https://github.com/KM-opensource-crypto-wallet/mobile_app)).
- The web wallets at app.dokwallet.com and app.kimlwallet.com
  ([web_wallet](https://github.com/KM-opensource-crypto-wallet/web_wallet)).
- The shared chain code
  ([blockchains](https://github.com/KM-opensource-crypto-wallet/blockchains)).
- Our backend APIs and the RPC proxy the apps call.
- Our smart contracts, including the EIP-7702 batch contract
  (`BatchExecutor`).

We are most interested in issues that could:

- expose a recovery phrase, private key, password or backup;
- move funds or sign a transaction the user did not approve;
- show the user a different transaction from the one that is signed;
- bypass the app lock, the encrypted vault or biometric unlock;
- link a user's addresses or identity in a way our privacy policy does not
  describe.

## Out of scope

- Issues in third-party services we do not run (for example wallets, dApps,
  RPC providers or exchanges), unless our code uses them in an unsafe way.
- Attacks that need a rooted, jailbroken or already compromised device.
- Social engineering, phishing of our staff or users, and physical attacks.
- Denial of service, spam and rate-limit findings.
- Reports from automated scanners with no working proof of impact.
- Missing best practices with no security impact (for example headers or
  cookie flags).

## How to report

Email **support@dokwallet.com** with the subject line **Security report**.
Please include:

- what you found and which app, version or service it affects;
- the steps to reproduce it, or a proof of concept;
- what an attacker could do with it.

We reply within 3 business days, keep you updated while we work on a fix, and
tell you when it is released.

## Rules

- Test only with wallets and accounts you own. Never access, change or move
  anyone else's funds or data.
- Use testnets where you can. If you need mainnet, use small amounts.
- Do not degrade our services or other users' experience.
- Give us time to fix the issue before you share it (see Disclosure).

## Rewards

We pay a reward for every valid, in-scope report that is new to us. The amount
depends on the severity and impact of the issue, and on the quality of the
report. The first person to report an issue receives the reward.

## Disclosure

Please keep the details private until we have released a fix, or for 90 days
from your report, whichever comes first. Fixes reach users through App Store,
Google Play and web updates. With your agreement, we credit you when we
publish the fix.

## Safe Harbor

If you make a good-faith effort to follow this policy, Moreover4u2 Ltd and
KIML View Ltd:

- consider your research authorised;
- will not take legal action against you or ask anyone to, including under
  computer misuse laws or our terms of service;
- will make it known that you acted under this policy if anyone else takes
  action against you.

If you are unsure whether something is allowed, ask us at the address above
before you test it.
