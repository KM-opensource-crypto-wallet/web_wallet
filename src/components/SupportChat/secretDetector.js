// Client-side copy of the backend utils/supportChat/secretDetector.js. Keep the
// rules of findSecret identical: both copies run against
// __fixtures__/secret-cases.json. The forms of the keys are in the shared
// helper/secretForms.
import {Keypair} from '@solana/web3.js';
import {
  HASH_LIKE_KEY_FORM,
  KEY_FORM,
  PHRASE_WORDS as WORDS,
  WIF_FORM,
  XPRV_FORM,
  createFormSearch,
  createFormTest,
} from 'dok-wallet-blockchain-networks/helper/secretForms';

const hasWif = createFormTest(WIF_FORM);
const hasXprv = createFormTest(XPRV_FORM);
const hasKey = createFormTest(KEY_FORM);
const findHashLikeKeys = createFormSearch(HASH_LIKE_KEY_FORM);
const SOLANA = /\b[1-9A-HJ-NP-Za-km-z]{87,88}\b/g;
const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const KEY_WORDS = new Set([
  'key',
  'keys',
  'private',
  'priv',
  'privkey',
  'privatekey',
  'secret',
  'secretkey',
  'pk',
  'pvt',
  'pvtkey',
  // Spanish, German, French, Italian, Portuguese, Russian.
  'clave',
  'llave',
  'privada',
  'schlüssel',
  'privatschlüssel',
  'clé',
  'privée',
  'chiave',
  'chiavi',
  'privata',
  'chave',
  'ключ',
  'приватный',
  'закрытый',
]);
// Languages that put no space between words.
const KEY_SIGNS = /私钥|私鑰|密钥|秘密鍵/;
const HASH_WORDS = new Set([
  'transaction',
  'transactions',
  'tx',
  'txn',
  'txid',
  'txhash',
  'hash',
  'transacción',
  'transaktion',
  'transazione',
  'transação',
  'транзакция',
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
// Also in a message that is a part of a phrase. Not in a longer one: without
// "to" and "from" ordinary English comes close to a phrase.
const PART_LABELS = new Set([
  ...LABELS,
  ...(
    'to from come comes goes spelled spelt spelling written ' +
    'wallet mnemonic backup ' +
    'wort wörter ist sind das die der und dann kommt nächste nächstes letzte ' +
    'letztes erste erstes zweite zweites dritte drittes bis ' +
    'la las el palabra palabras es son luego siguiente siguientes primera ' +
    'segunda tercera última hasta ' +
    'le les mot mots est sont et puis suivant suivants premier deuxième ' +
    'troisième dernier ' +
    'parola parole sono poi prossima prima seconda terza ultima ' +
    'palavra palavras são depois próxima primeira terceira ' +
    'слово слова это первое второе третье потом затем'
  ).split(' '),
]);
// BIP-39 words that ordinary messages are full of ("please cancel that order").
const EVERYDAY = new Set(
  (
    'able about access account action actual add address again agent ' +
    'all allow already always amount animal another answer any ' +
    'approve ask asset auto badge balance banner because become ' +
    'before begin best better between bonus bridge bring broken call ' +
    'camera can cancel card cash change charge chat check choose ' +
    'claim clean click client close code coin come common company ' +
    'confirm connect copy correct cost country cover crash credit ' +
    'current custom day delay deposit detail device direct display ' +
    'double during earn easy empty enable enter entry error exact ' +
    'exchange exit expect explain extra face fee few file find finger ' +
    'finish fix forget fresh friend game gas general give good great ' +
    'group happy have hello help hidden high history hold home hour ' +
    'human icon idea image increase input inside install into invest ' +
    'issue item just keep key know language later learn leave left ' +
    'like limit link list live load lock mail make market maximum ' +
    'mean memory menu message minimum minute mobile model month ' +
    'morning move must name near need network never news night normal ' +
    'nothing notice off offer old online open option order other ' +
    'output own page payment people person phone photo picture place ' +
    'please post power present price private problem profit public ' +
    'purchase put question quick raise rate ready real reason receive ' +
    'record reduce refuse remember remove repair repeat replace ' +
    'report require response result return reveal review reward right ' +
    'run safe same save say scan scheme school screen search secret ' +
    'section security select sell service session setup share short ' +
    'side sign simple since slow small smart someone soon sorry ' +
    'source speak special speed spend stable start state stay still ' +
    'submit such sure swap switch system tag talk tell test text ' +
    'thank there they thing ticket time today together token tomorrow ' +
    'top total track trade transfer trust try twice type unable under ' +
    'unknown unlock until update upgrade use used useful usual valid ' +
    'vault verify version very video view visit wait want way welcome ' +
    'what when where will window work world worth write wrong year ' +
    'you young zero ' +
    'april august october december weekend tonight laptop monitor ' +
    'visa apple gold silver ripple atom solar satoshi digital document ' +
    'license nice perfect possible enough fine awesome amazing okay true ' +
    'false certain obvious long much more now only once often little local ' +
    'legal main manual number office original owner wife husband mother ' +
    'father brother sister'
  ).split(' '),
);
// The first four letters name a word of the list, so some people keep only
// these.
const STARTS = new Set([...WORDS].map(word => word.slice(0, 4)));
const WINDOW = 12;
// Of a phrase's words, at least this many are not everyday ones.
const MIN_UNUSUAL = 7;
// A line made of phrase words: at least this many, and this share of them.
const LIST_LINE_WORDS = 2;
const LIST_LINE_SHARE = 0.8;
const MIN_HITS = 11;
// Messages of nothing but phrase words: with this many different ones that are
// not everyday words, a phrase is being typed in parts.
const MIN_PART_WORDS = 4;
// A longer line is a sentence, not a part of a phrase.
const MAX_LINE_WORDS = 24;
const KEY_CONTEXT = 40;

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

const shortWord = t => (t.length < 5 && STARTS.has(t) ? t : null);
const phraseWord = t => (WORDS.has(t) ? t : null);

// Words of other scripts count as well: a question in Russian is no list only
// because "visa" is in it.
const WORD = /\p{Script=Latin}+|[^\P{L}\p{Script=Latin}]+/gu;
const wordsWithoutLabels = (line, labels) =>
  (line.match(WORD) || [])
    .filter(t => t.length > 1 && !labels.has(t))
    .map(phraseWord);

const isListLine = words => {
  const hits = words.filter(Boolean).length;
  return hits >= LIST_LINE_WORDS && hits / words.length >= LIST_LINE_SHARE;
};

// The phrase words of the lines that hold nothing else.
const listedWords = text =>
  text
    .split('\n')
    .map(line => wordsWithoutLabels(line, PART_LABELS))
    .filter(
      words =>
        words.length === 1 ||
        (words.length <= MAX_LINE_WORDS && isListLine(words)),
    )
    .flat()
    .filter(Boolean);

// "ladder orbit", then "velvet copper": no question looks like this, and the
// parts before the last one would already be with the AI provider.
const isPhraseInParts = text =>
  new Set(listedWords(text).filter(word => !EVERYDAY.has(word))).size >=
  MIN_PART_WORDS;

/**
 * Whether a message looks like the next words of a phrase. For a chat in which
 * a part of one was blocked already.
 */
export const isWordList = message => {
  const text = message.toLowerCase();
  return WORDS.has(text) || listedWords(text).some(word => !EVERYDAY.has(word));
};

// A phrase without spaces: letters that can be cut into words of the list, with
// nothing left over.
const isGluedPhrase = letters => {
  // At each place: the most words that end there, null when none do.
  const counts = [0];
  for (let end = 1; end <= letters.length; end++) {
    counts[end] = null;
    for (let size = 3; size <= Math.min(8, end); size++) {
      const before = counts[end - size];
      if (
        before !== null &&
        before >= (counts[end] ?? 0) &&
        WORDS.has(letters.slice(end - size, end))
      ) {
        counts[end] = before + 1;
      }
    }
  }
  return counts[letters.length] >= MIN_HITS;
};

// The names in a list such as [{"word": "ladder", "id": 0}] or w1=ladder&w2=orbit.
// Read word by word: one pattern for "name and sign" would start again at each
// letter of a long word. Digits in front of a name stay.
const WORD_AND_SIGN = /([\p{L}\d_]+)(["']?\s*[:=])?/gu;
const withoutFieldNames = text =>
  text.replace(WORD_AND_SIGN, (all, word, sign) =>
    sign && /[\p{L}_]/u.test(word) ? `${/^\d*/.exec(word)[0]} ` : all,
  );

const isMnemonic = input => {
  const text = input.toLowerCase();
  const tokens = text.split(/[^a-z0-9]+/).filter(t => t && !/^\d+$/.test(t));
  if (hasPhrase(tokens.map(phraseWord))) return true;
  if (hasPhrase(tokens.map(shortWord), MIN_UNUSUAL)) return true;
  if ((text.match(/[a-z]+/g) || []).some(isGluedPhrase)) return true;
  const values = withoutFieldNames(text).match(/[a-z]+/g) || [];
  if (hasPhrase(values.map(phraseWord))) return true;
  // The same without the labels, and once more with only the lines that list
  // phrase words: a phrase sent in parts has other messages between them.
  // Without its small words ordinary English comes close, so these two also
  // ask for unusual words.
  const lines = text.split('\n').map(line => wordsWithoutLabels(line, LABELS));
  return (
    hasPhrase(lines.flat(), MIN_UNUSUAL) ||
    hasPhrase(lines.filter(isListLine).flat(), MIN_UNUSUAL) ||
    isPhraseInParts(text)
  );
};

// Whole words only, so "keyboard", "monkey" and "privacy" do not count.
// camelCase and snake_case are split first, so "privateKey" and "private_key" do.
const hasWordOf = (text, words) =>
  (
    text
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .toLowerCase()
      .match(/\p{L}+/gu) || []
  ).some(word => words.has(word));

const hasKeyWord = text => hasWordOf(text, KEY_WORDS) || KEY_SIGNS.test(text);

// A key that looks like a transaction hash: only next to a word such as "key".
const hasNamedKey = text =>
  findHashLikeKeys(text).some(({index, value}) => {
    const end = index + value.length;
    const before = text.slice(Math.max(0, index - KEY_CONTEXT), index);
    const after = text.slice(end, end + KEY_CONTEXT);
    // "Here is my transaction: 0x…", after a question about the private key.
    const line = `${before.split('\n').pop()} ${after.split('\n')[0]}`;
    if (hasWordOf(line, HASH_WORDS) && !hasKeyWord(line)) return false;
    return hasKeyWord(before) || hasKeyWord(after);
  });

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
  if (hasWif(text)) return 'wif';
  if (hasXprv(text)) return 'xprv';
  if (hasKey(text)) return 'key';
  if (hasSolanaKey(text)) return 'solana';
  if (hasNamedKey(text)) return 'hex';
  return null;
};
