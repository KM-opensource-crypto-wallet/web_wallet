// Pure redaction helpers shared by every Sentry hook (events, breadcrumbs,
// logs). This is a non-custodial wallet: a leaked mnemonic or private key is
// unrecoverable, so redaction errs on the side of over-matching. Public data
// support genuinely needs (a tx hash) is re-allowed per call via `allowKeys`.

import {hideAmounts} from 'dok-wallet-blockchain-networks/helper/hideAmounts';
import {hideKeyInHost} from 'dok-wallet-blockchain-networks/helper/rpcUrlFilter';
import {
  ADDRESS_FORM,
  DAMAGED_HEX_FORM,
  KEY_FORM,
  WIF_FORM,
  XPRV_FORM,
  createFormFilter,
  hidePhrases,
  isPhrase,
} from 'dok-wallet-blockchain-networks/helper/secretForms';

export const MAX_STRING_LENGTH = 1024;
const MAX_DEPTH = 5;

// JSON-ish `"privateKey":"..."` pairs inside stringified objects, e.g. the
// `console.error('...', JSON.stringify(axiosError))` sites in the submodule.
const JSON_SENSITIVE_PAIR_RE =
  /"(phrase|mnemonic|seed|seedPhrase|privateKey|private_key|privKey|extendedPrivateKey|xprv|wif|secret|password|passwd|pin|salt|authorization|accessToken|access_token|refreshToken)"\s*:\s*"(?:[^"\\]|\\.)*"/gi;
// The same pairs inside JSON that was stringified again (`\"privateKey\":\"…\"`,
// up to five escape levels). The value's closing quote has n backslashes
// before it (n captured from the key, `\1`). Each stringify doubles a
// backslash, so inside the value every escape has exactly one shape:
//   [^\\"]          an ordinary character
//   \1\1\\\\        an escaped backslash  (2n+2 backslashes)
//   \1\1\\"         an escaped quote      (2n+1 backslashes and a quote)
//   \1\\(?![\\"])   another escape such as \n or \uXXXX (n+1 backslashes)
// Only one shape fits any position, so the scan never backtracks through
// alternatives and stays linear, even on unterminated input; the opening run
// is capped at 31 backslashes for the same reason.
const ESCAPED_JSON_SENSITIVE_PAIR_RE =
  /(\\{1,31})"(phrase|mnemonic|seed|seedPhrase|privateKey|private_key|privKey|extendedPrivateKey|xprv|wif|secret|password|passwd|pin|salt|authorization|accessToken|access_token|refreshToken)\1"\s*:\s*\1"(?:[^\\"]|\1\1\\\\|\1\1\\"|\1\\(?![\\"]))*?\1"/gi;
// Solana 64-byte secret keys in base58 (also matches tx signatures).
const BASE58_SECRET_RE = /\b[1-9A-HJ-NP-Za-km-z]{85,88}\b/g;
// 32 bytes of hex or more: keys (EVM, Solana, XRP with its 00 in front), and
// call data, which has addresses in it. Also matches tx hashes, which is why
// `tx_hash` is allow-listed as a structured attribute instead.
const LONG_HEX_RE = /(?:0[xX])?[0-9a-fA-F]{64,}/g;
const hideKeys = [
  XPRV_FORM,
  KEY_FORM,
  WIF_FORM,
  DAMAGED_HEX_FORM,
  // 32 or 64 bytes as base64: the keys of THORChain.
  '[A-Za-z0-9+/]{43}=|[A-Za-z0-9+/]{86}==',
].map(form => createFormFilter(form, '[REDACTED_KEY]'));
// Which program of Solana refused a transaction is public, and support needs it.
const hideAddresses = createFormFilter(
  ADDRESS_FORM,
  '[REDACTED_ADDRESS]',
  'Program ',
);
// Libraries repeat the text they could not read as hex: it can be a mistyped key.
const UNREADABLE_HEX_RE =
  /((?:BytesLike value|hex string|Invalid character in)(?:[^\r\n]{0,60}?[^0-9A-Za-z\r\n])?)[0-9A-Za-z]{40,}/g;
// With its 0x it cannot be anything else, whatever stands beside it, also with
// a wrong letter in it.
const EVM_ADDRESS_RE = /0[xX](?:[0-9a-fA-F]{40}|[0-9A-Za-z]{40,})/g;
// 12-24 words of 3-8 letters: the BIP39 word shape, separated by spaces or
// commas. Only the first word may start with a capital; the rest must be
// lowercase, which keeps prose ("Error in fetch ...") from matching. English
// phrases in any other form are found by their words (hidePhrases).
const MNEMONIC_RE =
  /\b[a-zA-Z][a-z]{2,7}(?:(?:\s*,\s*|\s+)[a-z]{3,8}){11,23}\b/g;
// What follows the "?" or "#" of a link: receiver, amount and memo of a payment
// link, the key of a node. The whole link is taken at once and has no limit in
// its length: a key can be long, and each sign is read once.
const LINK_RE = /[a-z][a-z0-9+.-]{1,30}:\/\/[^\s"'<>\\]+/gi;
const LINK_QUERY_RE = /([?#]).+/;
// The key in the address of a server: a name and password, or a long part of the
// host or the path. A password can hold the signs that end a link in a text, so
// it goes first.
const LINK_LOGIN_RE = /\b((?:https?|wss?):\/\/)[^\s/?#"<>\\]+@/gi;
const WEB_LINK_RE = /\b(?:https?|wss?):\/\/[^\s"'<>\\,;)]+/gi;
const LINK_HOST_RE = /(:\/\/(?:\[REDACTED\]@)?)([^/?#]+)/;
const LINK_KEY_RE =
  /\/(?:(?=[\w-]*\d)[\w-]{16,}|[\w-]{32,})(?=[/?#]|[^\w-]*$)/g;
const hideLinkKeys = text =>
  text
    .replace(LINK_LOGIN_RE, '$1[REDACTED]@')
    .replace(WEB_LINK_RE, link =>
      link
        .replace(
          LINK_HOST_RE,
          (_, start, host) => start + hideKeyInHost(host, '[REDACTED]'),
        )
        .replace(LINK_KEY_RE, '/[REDACTED]'),
    );
// Record ids: UUIDs (install, wallet and alert owner ids) and 24-hex database
// ids. The 32-hex Support ID has no dashes and no word boundary at 24, so it
// never matches.
const ID_SOURCE =
  '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}|[0-9a-fA-F]{24}';
const ID_RE = new RegExp(`\\b(?:${ID_SOURCE})\\b`, 'g');
const ID_SEGMENT_RE = new RegExp(`^(?:${ID_SOURCE})$`);

const SENSITIVE_KEY_RE =
  /phrase|mnemonic|seed|privatekey|private_key|privkey|xprv|wif|secret|password|passwd|salt|authorization|accesstoken|access_token|refreshtoken|^pin$|hash$/i;
// Axios error shape: request/response bodies and headers never leave the device.
const AXIOS_KEYS = new Set(['data', 'body', 'headers', 'config', 'request']);

export const scrubString = value => {
  if (typeof value !== 'string') {
    return value;
  }
  let out = value
    .replace(JSON_SENSITIVE_PAIR_RE, '"$1":"[REDACTED]"')
    .replace(ESCAPED_JSON_SENSITIVE_PAIR_RE, '$1"$2$1":$1"[REDACTED]$1"');
  out = hideKeys
    .reduce((text, hide) => hide(text), out)
    .replace(UNREADABLE_HEX_RE, '$1[REDACTED_KEY]')
    .replace(BASE58_SECRET_RE, '[REDACTED_KEY]')
    .replace(LONG_HEX_RE, '[REDACTED_HEX]')
    .replace(ID_RE, '[REDACTED_ID]')
    .replace(LINK_RE, link => link.replace(LINK_QUERY_RE, '$1[REDACTED]'));
  out = hideLinkKeys(
    hideAddresses(out).replace(EVM_ADDRESS_RE, '[REDACTED_ADDRESS]'),
  ).replace(MNEMONIC_RE, '[REDACTED_MNEMONIC]');
  out = hideAmounts(hidePhrases(out, '[REDACTED_MNEMONIC]'));
  if (out.length > MAX_STRING_LENGTH) {
    out = `${out.slice(0, MAX_STRING_LENGTH)}…[truncated]`;
  }
  return out;
};

// A list, also one the SDK turned into {"0": …, "1": …} (a Uint8Array).
const toList = value => {
  if (Array.isArray(value)) {
    return value;
  }
  return '0' in value && '1' in value ? Object.values(value) : [];
};

// A key as a list of its bytes.
const isByteList = list =>
  list.length >= 32 &&
  list.every(item => Number.isInteger(item) && item >= 0 && item <= 255);

const isWord = item => typeof item === 'string' && /^\s*\S+\s*$/.test(item);

// The words of a phrase in a list or an object: ['…', …], also with a few words
// in each entry, {word1: '…', …} or one in each entry, as in
// [{word: '…', id: 1}, …]. Longer texts are filtered on their own.
const wordsOf = value => {
  const isList = toList(value).length > 0;
  return Object.values(value).flatMap(item => {
    if (typeof item === 'string') {
      return isList || isWord(item) ? [item] : [];
    }
    if (!item || typeof item !== 'object') {
      return [];
    }
    const words = Object.values(item).filter(isWord);
    return words.length === 1 ? words : [];
  });
};

export const scrubObject = (value, options = {}, depth = 0) => {
  const allowKeys = options.allowKeys || [];
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value === 'string') {
    return scrubString(value);
  }
  if (typeof value !== 'object') {
    return value;
  }
  if (depth >= MAX_DEPTH) {
    return '[depth limit]';
  }
  if (ArrayBuffer.isView(value) || isByteList(toList(value))) {
    return '[REDACTED_KEY]';
  }
  // A phrase as single words: none of them gives it away alone.
  if (isPhrase(wordsOf(value))) {
    return '[REDACTED_MNEMONIC]';
  }
  if (Array.isArray(value)) {
    return value.map(item => scrubObject(item, options, depth + 1));
  }
  if (value instanceof Error) {
    return scrubString(value.message);
  }
  const out = {};
  for (const key of Object.keys(value)) {
    if (allowKeys.includes(key)) {
      out[key] = value[key];
      continue;
    }
    if (AXIOS_KEYS.has(key) || SENSITIVE_KEY_RE.test(key)) {
      continue;
    }
    // An object can be keyed by address.
    out[scrubString(key)] = scrubObject(value[key], options, depth + 1);
  }
  return out;
};

export const stripQuery = url => {
  if (typeof url !== 'string') {
    return url;
  }
  return url.split(/[?#]/)[0];
};

// `/notification-subscriptions/<id>` → `/notification-subscriptions/:id`.
export const maskPathIds = path => {
  if (typeof path !== 'string') {
    return path;
  }
  return path
    .split('/')
    .map(segment => (ID_SEGMENT_RE.test(segment) ? ':id' : segment))
    .join('/');
};
