# Security

How the KIML Wallet web app protects your keys and funds, and how to report a security problem.

## Reporting a vulnerability

Do not open a public issue, discussion or pull request for a security problem. Report it privately in either of these ways:

- Open a [private vulnerability report](https://github.com/KM-opensource-crypto-wallet/web_wallet/security/advisories/new) (the **Security** tab of this repository, then **Report a vulnerability**). Only you and our maintainers can see it.
- Email support@kimlwallet.com with the subject **Security report**.

Describe what you found, which app, version or service it affects, the steps to reproduce it or a proof of concept, and what an attacker could do with it. We reply within 3 business days, keep you updated while we work on a fix, and tell you when it is released.

Valid reports are rewarded by our bug bounty. Its scope, rules, rewards and safe harbor are in the [README](./README.md#bug-bounty).

## Security architecture

The KIML Wallet web app is non-custodial: only the user holds the keys, and nobody else, including us, can move their funds.

### Keys stay in the browser

- Recovery phrases and private keys are created or imported in the browser and are never sent to our servers or to anyone else. They leave the browser only in a Google Drive backup that you make yourself (see below).
- The app sends public addresses, never keys, to the blockchain providers and services it uses to show balances and send transactions. Registering a wallet with our backend sends a SHA-256 hash of each of its addresses, the wallet's id and an id of this installation, which links the wallets registered from it. The hashes are not salted, so anyone who already knows an address can match it. We use them to credit the partner a user came from: a new installation is matched to a partner by IP address, and buy and sell orders by their address hash. Registrations stay on our backend when a wallet is hidden or deleted.

### Encrypted vault

- Recovery phrases and private keys are kept in a vault encrypted with AES-256-GCM (WebCrypto) under a random data key. Each ciphertext is bound to its purpose, so one kind of encrypted item cannot be passed off as another.
- The data key is itself encrypted with a key derived from the wallet password using PBKDF2-HMAC-SHA256 with 600,000 iterations, computed in a Web Worker. The password is never stored; a wrong password simply fails to decrypt.
- The vault uses the same format as the mobile app.

### Google Drive backup (optional)

- Only if you make a backup, the recovery phrases and private keys of the wallets you choose leave the browser. They are encrypted first, with AES-256-GCM under a key derived from the backup password you set (PBKDF2-HMAC-SHA256, 100,000 iterations), and go to your own Google Drive. They pass through our web server, which hands them on to Google and does not keep them; it sees only the encrypted file.
- Whoever gets hold of that file can try passwords on it without a limit, so choose a long one that you use nowhere else.
- Besides the phrases and keys, the encrypted file holds the chosen wallets' names, addresses, coins and settings, and the id of this installation.
- Backups made by early versions have no backup password. They are only as safe as your Google account. The app can still restore them and then asks you to make a new one, which replaces the old file.

### Stored data

- App state is kept in IndexedDB. Only non-sensitive slices (the account flag and settings) are stored in plain form; wallets and everything else are sealed with a key from the vault and cannot be read until the user unlocks.
- Keys are stripped out of the stored state before it is written.
- The library we use for Lightning (Breez SDK) keeps its own database in the browser, with your Lightning payments, invoices and deposits. It has no setting to encrypt it, so it can be read without your password by anyone who can use this browser profile. That also goes for the Lightning payments of a hidden wallet: it stays when a single wallet is hidden or deleted. "Reset Wallet", and starting over after a forgotten password, remove it.

### Locking

- After the idle time set in Settings, and on logout, the app clears keys from memory, stops writing sealed data and locks the vault. Only a new password unlock brings the keys back.

### Approving transactions

- WalletConnect requests are decoded and shown before approval: the recipient, amounts, token approvals, typed-data permits and orders, and transactions on supported non-EVM chains. Risky requests, such as unlimited token approvals or calls the wallet cannot decode, need an extra "I understand" confirmation.
- For EVM transactions and batches, the app signs exactly the request the user reviewed: if the request changes after it was shown, the app refuses it.
- Batch sending (EIP-7702) delegates the account only to our `BatchExecutor` contract, which only the account itself can call. Authorizations are always bound to one chain and to that contract or to revoking the delegation.

### Error reports

- Crash and error reports from the browser are opt-in. The app asks on first launch whether to send them to Sentry, and Sentry starts in the browser only after the user agrees; from then on it starts as the page loads, so errors while the app starts are reported too. The choice can be changed in Settings at any time; turning reports off stops Sentry. Starting over after a forgotten password also clears the choice, and the app asks again.
- Errors in our own web server are always reported to Sentry. They are the server's errors, not data from the user's browser, and the request is removed from them before they are sent.
- Reports go through our own domain and are scrubbed of recovery phrases, private and extended keys, passwords, request bodies and wallet addresses before they are sent. Of a page address only the route is kept, without wallet ids or payment details.
- A report carries the Support ID shown in Contact Us, so that we can find it when you write to us. The transaction ID of a payment is included only when the payment failed.
- The filter looks for the known forms of phrases, keys and addresses. It is a second line of defense, because a value in a form it does not know would get through.
- The same answer switches Google Analytics on where the site uses it. It then sees which pages you open (the route only), and the usual technical data of a visit, such as the browser and the IP address.

### Limits

- Malicious browser extensions, malware on the computer, or a phishing copy of the site can defeat these protections. Use only app.kimlwallet.com.
- Balances, history, fees, nonces and unspent outputs (UTXOs) come from blockchain RPC providers and our RPC proxy, or from a custom RPC URL you add. The wallet does not run a light client, so it trusts what those providers return. A dishonest provider cannot sign anything, but it can show wrong balances, and the fees, nonces and UTXOs it returns go into the transactions you sign: it could raise a fee or make a transaction fail or get stuck. The send screen shows the fee before you confirm. The Solana priority fee is capped; EVM gas prices are not.
- Recovery phrases written down or stored outside the wallet are outside its protection.
