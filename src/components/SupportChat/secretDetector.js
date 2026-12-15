// Client-side copy of the backend utils/supportChat/secretDetector.js. Keep the
// rules identical: both copies run against __fixtures__/secret-cases.json.
import englishMnemonics from 'bip39/src/wordlists/english.json';
import {Keypair} from '@solana/web3.js';

const WORDS = new Set(englishMnemonics);

// WIF: Bitcoin (5, K, L), testnet (9, c), Dogecoin (Q) and Litecoin (T);
// uncompressed Dogecoin and Litecoin keys start with 6.
const WIF = /\b[5KL9cQT6][1-9A-HJ-NP-Za-km-z]{50,51}\b/;
const XPRV = /\b[xyztuvYZUV]prv[1-9A-HJ-NP-Za-km-z]{100,112}\b/;
const SOLANA = /\b[1-9A-HJ-NP-Za-km-z]{87,88}\b/g;
const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const HEX = /\b(?:0x)?[0-9a-fA-F]{64}\b/g;
// Secrets that announce themselves by their format alone.
// Stellar secret seed: "S" + 55 base32 characters.
const STELLAR_SECRET = /\bS[A-Z2-7]{55}\b/;
// XRP family seed: "s" + 28 characters of the XRP alphabet (secp256k1), or
// "sEd" + 28 (Ed25519).
const XRP_SEED =
  /\bs(?:Ed)?[rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz]{28}\b/;
// Tezos secret keys: ed25519 seed (edsk, 54 characters) or expanded key
// (edsk, 98), secp256k1 (spsk, 54) and P-256 (p2sk, 54).
const TEZOS_SECRET =
  /\b(?:(?:edsk|spsk|p2sk)[1-9A-HJ-NP-Za-km-z]{50}|edsk[1-9A-HJ-NP-Za-km-z]{94})\b/;
// Keys written with their own prefix: Aptos (AIP-80), Sui, Cardano bech32.
const PREFIXED_KEY =
  /\b(?:(?:ed25519|secp256k1)-priv-0x[0-9a-fA-F]{64}|suiprivkey1[02-9ac-hj-np-z]{50,}|(?:ed25519e?_sk|ed25519_bip32_sk|acct_xsk|root_xsk|xprv)1[02-9ac-hj-np-z]{50,})\b/;
// DER-encoded private keys (Hedera): ed25519 and secp256k1.
const DER_KEY =
  /\b(?:302e020100300506032b657004220420|3030020100300706052b8104000a04220420)[0-9a-fA-F]{64}\b/i;
const KEY_WORDS = new Set([
  'key',
  'keys',
  'private',
  'priv',
  'privkey',
  'privatekey',
  'secret',
  'secretkey',
]);
const WINDOW = 12;
const MIN_HITS = 11;
const HEX_CONTEXT = 40;

// Every Unicode format character (soft hyphen, zero-width, word joiner, bidi
// marks, BOM): all are invisible and can split a pasted word in two.
const INVISIBLE = /\p{Cf}/gu;
const normalise = (text, replacement) =>
  text.normalize('NFKC').replace(INVISIBLE, replacement);

const isMnemonic = text => {
  const tokens = text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(t => t && !/^\d+$/.test(t));
  if (tokens.length < MIN_HITS) return false;
  const flags = tokens.map(t => (WORDS.has(t) ? 1 : 0));
  if (tokens.length < WINDOW) return flags.every(Boolean);
  let hits = flags.slice(0, WINDOW).reduce((a, b) => a + b, 0);
  if (hits >= MIN_HITS) return true;
  for (let i = WINDOW; i < flags.length; i++) {
    hits += flags[i] - flags[i - WINDOW];
    if (hits >= MIN_HITS) return true;
  }
  return false;
};

// Whole words only, so "keyboard", "monkey" and "privacy" do not count.
// camelCase and snake_case are split first, so "privateKey" and "private_key" do.
const hasKeyWord = text =>
  text
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z]+/)
    .some(word => KEY_WORDS.has(word));

const hasKeyedHex = text => {
  for (const m of text.matchAll(HEX)) {
    const before = text.slice(Math.max(0, m.index - HEX_CONTEXT), m.index);
    const after = text.slice(
      m.index + m[0].length,
      m.index + m[0].length + HEX_CONTEXT,
    );
    if (hasKeyWord(before) || hasKeyWord(after)) return true;
  }
  return false;
};

const decodeBase58 = text => {
  const bytes = [];
  for (const char of text) {
    let carry = BASE58.indexOf(char);
    if (carry < 0) return null;
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  for (const char of text) {
    if (char !== '1') break;
    bytes.push(0);
  }
  return Uint8Array.from(bytes.reverse());
};

// A Solana secret key is 64 bytes: the ed25519 seed, then its own public key.
// A transaction signature has the same length, but its second half is not the
// public key of its first half, so only a real key matches.
const isSolanaKey = token => {
  const bytes = decodeBase58(token);
  if (!bytes || bytes.length !== 64) return false;
  try {
    Keypair.fromSecretKey(bytes);
    return true;
  } catch {
    return false;
  }
};

const hasSolanaKey = text => {
  for (const m of text.matchAll(SOLANA)) {
    if (isSolanaKey(m[0])) return true;
  }
  return false;
};

export const findSecret = input => {
  const text = normalise(input, '');
  if (isMnemonic(text) || isMnemonic(normalise(input, ' '))) return 'mnemonic';
  if (WIF.test(text)) return 'wif';
  if (XPRV.test(text)) return 'xprv';
  if (
    STELLAR_SECRET.test(text) ||
    XRP_SEED.test(text) ||
    TEZOS_SECRET.test(text) ||
    PREFIXED_KEY.test(text) ||
    DER_KEY.test(text)
  ) {
    return 'key';
  }
  if (hasSolanaKey(text)) return 'solana';
  if (hasKeyedHex(text)) return 'hex';
  return null;
};
