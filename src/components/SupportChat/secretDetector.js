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
// Words people write around the words of a phrase: "the first word is …, then
// …", "word 2: …", "here are the next three: …".
const LABELS = new Set(
  (
    'the and is are was be it its this that these here my of with by so now ok ' +
    'okay then next also after followed comma last final rest more part word ' +
    'words number no nr num ones seed phrase recovery st nd rd th first second ' +
    'third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth ' +
    'one two three four five six seven eight nine ten eleven twelve ' +
    'thirteen thirteenth fourteen fourteenth fifteen fifteenth sixteen ' +
    'sixteenth seventeen seventeenth eighteen eighteenth nineteen nineteenth ' +
    'twenty twentieth'
  ).split(' '),
);
// BIP-39 words that ordinary messages are full of ("please cancel that order").
const EVERYDAY = new Set(
  (
    'about account action actual add address again all allow already ' +
    'always amount animal answer any ask balance because become before ' +
    'begin best better between bring broken call can cancel card cash ' +
    'change check choose clean click close code coin come common ' +
    'confirm connect copy correct cost credit custom day detail device ' +
    'direct display during easy empty enter error exact exchange exit ' +
    'extra fee few find finish fix friend game general give good great ' +
    'group happy have help high history home hour idea image inside ' +
    'invest issue item just keep know language later learn leave like ' +
    'link list live load make mean message minute mobile model month ' +
    'morning move must name near need network never news night normal ' +
    'notice off offer open option order other output own page people ' +
    'phone photo picture place please power present price private ' +
    'problem profit public put question quick ready real reason receive ' +
    'record refuse remember remove repair repeat report require return ' +
    'review right run safe same save say scan scheme school screen ' +
    'search secret section security select sell service setup share ' +
    'side sign simple since slow small smart someone soon speak special ' +
    'speed stable start state stay still submit such sure swap switch ' +
    'system talk tell test text thank they thing time today together ' +
    'token tomorrow top total trade transfer trust try type unable ' +
    'under unknown until update upgrade use useful usual valid version ' +
    'very video view visit wait want way welcome what when where will ' +
    'window work world write wrong year you young'
  ).split(' '),
);
const WINDOW = 12;
// Of a phrase's words, at least this many are not everyday ones.
const MIN_UNUSUAL = 7;
// A line made of phrase words: at least this many, and this share of them.
const LIST_LINE_WORDS = 2;
const LIST_LINE_SHARE = 0.8;
const MIN_HITS = 11;
const HEX_CONTEXT = 40;

// Every Unicode format character (soft hyphen, zero-width, word joiner, bidi
// marks, BOM): all are invisible and can split a pasted word in two.
const INVISIBLE = /\p{Cf}/gu;
const normalise = (text, replacement) =>
  text.normalize('NFKC').replace(INVISIBLE, replacement);

// `words`: in order, null for a word that is not on the BIP-39 list.
const hasPhrase = (words, minUnusual = 0) => {
  if (words.length < MIN_HITS) return false;
  for (let i = 0; i === 0 || i + WINDOW <= words.length; i++) {
    const hits = words.slice(i, i + WINDOW).filter(Boolean);
    if (
      hits.length >= MIN_HITS &&
      hits.filter(w => !EVERYDAY.has(w)).length >= minUnusual
    ) {
      return true;
    }
  }
  return false;
};

const phraseWord = t => (WORDS.has(t) ? t : null);

const wordsWithoutLabels = line =>
  line
    .split(/[^a-z]+/)
    .filter(t => t.length > 1 && !LABELS.has(t))
    .map(phraseWord);

const isListLine = words => {
  const hits = words.filter(Boolean).length;
  return hits >= LIST_LINE_WORDS && hits / words.length >= LIST_LINE_SHARE;
};

const isMnemonic = input => {
  const text = input.toLowerCase();
  const tokens = text.split(/[^a-z0-9]+/).filter(t => t && !/^\d+$/.test(t));
  if (hasPhrase(tokens.map(phraseWord))) return true;
  // The same without the labels, and once more with only the lines that list
  // phrase words: a phrase sent in parts has other messages between them.
  // Without its small words ordinary English comes close, so these two also
  // ask for unusual words.
  const lines = text.split('\n').map(wordsWithoutLabels);
  return (
    hasPhrase(lines.flat(), MIN_UNUSUAL) ||
    hasPhrase(lines.filter(isListLine).flat(), MIN_UNUSUAL)
  );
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
