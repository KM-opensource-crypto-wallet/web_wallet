import {
  addresses,
  keys,
  phrases,
} from 'dok-wallet-blockchain-networks/helper/__fixtures__/secretForms.json';
import {maskPathIds, scrubObject, scrubString, stripQuery} from './scrub';

const MNEMONIC =
  'abandon ability able about above absent absorb abstract absurd abuse access accident';
const HEX64 = 'a'.repeat(64);
const WIF = 'L1aW4aubDFB7yfras2S1mN3bqg9nwySY8nkoLmJebSLD5BWv3ENZ';

describe('scrubString', () => {
  it('redacts a 12-word mnemonic embedded in text', () => {
    const out = scrubString(`phrase was ${MNEMONIC} end`);
    expect(out).not.toContain('abandon ability');
    expect(out).toContain('[REDACTED_MNEMONIC]');
  });

  it('redacts a 24-word mnemonic', () => {
    const words = Array(24).fill('zoo').join(' ');
    expect(scrubString(words)).toBe('[REDACTED_MNEMONIC]');
  });

  // Our own messages name what the user has or can send. They are shown on
  // the screen and written to the log as they are.
  it('takes amounts out of a message', () => {
    expect(
      scrubString(
        'Not enough BTC: this payment needs 0.51 BTC with its network fee, and this wallet has 0.42 BTC.',
      ),
    ).toBe(
      'Not enough BTC: this payment needs [AMOUNT] BTC with its network fee, and this wallet has [AMOUNT] BTC.',
    );
    expect(
      scrubObject({
        error: 'You can send up to 1200000 now.',
        list: ['the provider asks for 5 beam instead of 4 beam.'],
        cause: new Error('This account can send 0.9 XLM.'),
      }),
    ).toEqual({
      error: 'You can send up to [AMOUNT] now.',
      list: ['the provider asks for [AMOUNT] beam instead of [AMOUNT] beam.'],
      cause: 'This account can send [AMOUNT] XLM.',
    });
  });

  it('leaves ordinary sentences alone', () => {
    const msg = 'Error in fetch balance for bitcoin: request timed out';
    expect(scrubString(msg)).toBe(msg);
  });

  it('redacts 64-hex with and without 0x prefix', () => {
    expect(scrubString(`key=0x${HEX64}`)).toBe('key=[REDACTED_HEX]');
    expect(scrubString(`key=${HEX64}`)).toBe('key=[REDACTED_HEX]');
  });

  it('redacts EVM addresses', () => {
    expect(
      scrubString(
        'balance for 0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045 failed',
      ),
    ).toBe('balance for [REDACTED_ADDRESS] failed');
  });

  it('redacts EVM addresses inside identifiers and URLs', () => {
    const address = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
    expect(scrubString(`addr_${address}_balance`)).toBe(
      'addr_[REDACTED_ADDRESS]_balance',
    );
    expect(scrubString(`/address/${address}/tx`)).toBe(
      '/address/[REDACTED_ADDRESS]/tx',
    );
    expect(scrubString(address.replace('0x', '0X'))).toBe('[REDACTED_ADDRESS]');
  });

  it('redacts EVM addresses after URL-encoded delimiters', () => {
    const address = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
    expect(scrubString(`?params=%5B%22${address}%22%5D`)).toBe(
      '?params=%5B%22[REDACTED_ADDRESS]%22%5D',
    );
    expect(scrubString(`/address%2f${address}`)).toBe(
      '/address%2f[REDACTED_ADDRESS]',
    );
  });

  // With its 0x it cannot be anything else.
  it('redacts EVM addresses with a letter beside them', () => {
    const address = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
    expect(scrubString(`wallet${address} failed`)).toBe(
      'wallet[REDACTED_ADDRESS] failed',
    );
    expect(scrubString(`${address}Z failed`)).toBe(
      '[REDACTED_ADDRESS]Z failed',
    );
  });

  it('redacts an address that names a field', () => {
    const address = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';
    expect(scrubObject({[address]: '1.0', chain: 'bitcoin'})).toEqual({
      '[REDACTED_ADDRESS]': '1.0',
      chain: 'bitcoin',
    });
  });

  it('redacts an address after a JSON escape in stringified text', () => {
    const address = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
    expect(scrubString(JSON.stringify(`failed for\n${address}`))).toBe(
      '"failed for\\n[REDACTED_ADDRESS]"',
    );
    expect(scrubString(JSON.stringify(`a\t${address}`))).toBe(
      '"a\\t[REDACTED_ADDRESS]"',
    );
  });

  it('redacts a 32-byte padded address as hex, not as an address', () => {
    const topic = `0x${'0'.repeat(24)}d8da6bf26964af9d7eed9e03e53415d37aa96045`;
    expect(scrubString(topic)).toBe('[REDACTED_HEX]');
  });

  it('leaves shorter hex such as a function selector alone', () => {
    expect(scrubString('selector 0xa9059cbb')).toBe('selector 0xa9059cbb');
  });

  it('redacts a WIF private key', () => {
    expect(scrubString(`wif ${WIF}`)).toBe('wif [REDACTED_KEY]');
  });

  it('redacts extended private keys', () => {
    const xprv = 'xprv' + 'A'.repeat(107);
    expect(scrubString(xprv)).toBe('[REDACTED_KEY]');
  });

  it.each(['x', 'y', 'z', 't', 'u', 'v', 'Y', 'Z', 'U', 'V'])(
    'redacts SLIP-132 %sprv extended private keys',
    prefix => {
      const key = `${prefix}prv` + 'A'.repeat(107);
      expect(scrubString(`key ${key} end`)).toBe('key [REDACTED_KEY] end');
    },
  );

  it.each([
    ['uncompressed testnet', '9' + 'A'.repeat(50)],
    ['compressed testnet', 'c' + 'A'.repeat(51)],
    ['uncompressed mainnet', '5' + 'A'.repeat(50)],
    ['compressed mainnet', 'K' + 'A'.repeat(51)],
  ])('redacts %s WIF keys', (_label, key) => {
    expect(scrubString(`wif ${key}`)).toBe('wif [REDACTED_KEY]');
  });

  it('redacts sensitive JSON key/value pairs inside stringified objects', () => {
    const json = JSON.stringify({
      privateKey: 'secret-value',
      password: 'hunter2',
      chain: 'ethereum',
    });
    const out = scrubString(json);
    expect(out).not.toContain('secret-value');
    expect(out).not.toContain('hunter2');
    expect(out).toContain('"chain":"ethereum"');
  });

  it('redacts a Solana base58 secret key', () => {
    const key =
      'DyXZZCSiBREJ8YZ5cULd7PVdKpbkhHvHJ7otbJmLJajJtRsyq1irMMqKimYeKvRmZ8Sc2qWLhKjYR4ekM8RSzkV';
    expect(scrubString(`sk ${key} end`)).toBe('sk [REDACTED_KEY] end');
  });

  it('redacts a Stellar secret seed', () => {
    const seed = 'SCZANGBA5YHTNYVVV4C3U252E2B6P6F5T3U6MM63WBSBZATAQI3EBTQ4';
    expect(scrubString(`seed ${seed} end`)).toBe('seed [REDACTED_KEY] end');
  });

  it('redacts 128-character hex keys with and without 0x prefix', () => {
    const hex128 = 'b'.repeat(128);
    expect(scrubString(`key=${hex128}`)).toBe('key=[REDACTED_HEX]');
    expect(scrubString(`key=0x${hex128}`)).toBe('key=[REDACTED_HEX]');
  });

  it('redacts a mnemonic that starts with a capital letter', () => {
    expect(scrubString(`phrase: A${MNEMONIC.slice(1)}.`)).toBe(
      'phrase: [REDACTED_MNEMONIC].',
    );
  });

  it.each([
    ['commas', ','],
    ['commas and spaces', ', '],
  ])('redacts a mnemonic separated by %s', (_label, separator) => {
    const out = scrubString(`[${MNEMONIC.split(' ').join(separator)}]`);
    expect(out).not.toContain('ability');
    expect(out).toBe('[[REDACTED_MNEMONIC]]');
  });

  it.each([
    ['once', 2],
    ['twice', 3],
  ])(
    'redacts sensitive pairs inside JSON escaped %s',
    (_label, stringifyCount) => {
      let json = {privateKey: 'secret-value', chain: 'ethereum'};
      for (let i = 0; i < stringifyCount; i++) {
        json = JSON.stringify(json);
      }
      const out = scrubString(json);
      expect(out).not.toContain('secret-value');
      expect(out).toContain('ethereum');
    },
  );

  it.each([
    ['once', 2],
    ['twice', 3],
  ])(
    'redacts a value with an embedded quote inside JSON escaped %s',
    (_label, stringifyCount) => {
      let json = {password: 'abc"leaked-part', chain: 'ethereum'};
      for (let i = 0; i < stringifyCount; i++) {
        json = JSON.stringify(json);
      }
      const out = scrubString(json);
      expect(out).not.toContain('leaked-part');
      expect(out).toContain('ethereum');
    },
  );

  it.each([
    ['once', 2],
    ['twice', 3],
  ])(
    'redacts a value ending in a backslash and the secret after it, JSON escaped %s',
    (_label, stringifyCount) => {
      let json = {
        password: 'leaked-a\\',
        secret: 'leaked-b',
        chain: 'ethereum',
      };
      for (let i = 0; i < stringifyCount; i++) {
        json = JSON.stringify(json);
      }
      const out = scrubString(json);
      expect(out).not.toMatch(/leaked/);
      expect(out).toContain('ethereum');
    },
  );

  it.each([
    ['once', 2],
    ['twice', 3],
  ])(
    'redacts a last field ending in a backslash, JSON escaped %s',
    (_label, stringifyCount) => {
      let json = {chain: 'ethereum', password: 'leaked-c\\'};
      for (let i = 0; i < stringifyCount; i++) {
        json = JSON.stringify(json);
      }
      const out = scrubString(json);
      expect(out).not.toContain('leaked-c');
      expect(out).toContain('ethereum');
    },
  );

  it('stays fast on an unterminated value with repeated escaped quotes', () => {
    const bs = '\\';
    const input = `${bs}"password${bs}":${bs}"${`${bs.repeat(3)}"`.repeat(
      24,
    )}incomplete`;
    const started = Date.now();
    scrubString(input);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('stays fast on a long run of backslashes', () => {
    const started = Date.now();
    scrubString(`${'\\'.repeat(100000)}"password`);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('leaves capitalised prose and comma lists alone', () => {
    const messages = [
      'Could not load the coin data from the server, retry later',
      'Chains: bitcoin, ethereum, solana, polygon',
    ];
    messages.forEach(msg => expect(scrubString(msg)).toBe(msg));
  });

  it('truncates very long strings', () => {
    const out = scrubString('x'.repeat(5000));
    expect(out.length).toBeLessThanOrEqual(1024 + 20);
    expect(out.endsWith('…[truncated]')).toBe(true);
  });

  it('passes non-strings through', () => {
    expect(scrubString(42)).toBe(42);
    expect(scrubString(null)).toBe(null);
  });
});

// The same list as the support chat's check, see helper/secretForms.
describe('every form of a secret', () => {
  it.each(keys)('redacts a key: $name', ({text}) => {
    const out = scrubString(`Error: cannot read ${text} here`);
    expect(out).toMatch(
      /^Error: cannot read \W*\[REDACTED_(KEY|HEX)\]\W* here$/,
    );
  });

  it.each(phrases)('redacts a phrase written with $name', ({text}) => {
    const out = scrubString(`Error: cannot read ${text} here`);
    expect(out).toContain('[REDACTED_MNEMONIC]');
    expect(out).not.toMatch(/abandon|accident/i);
  });

  it.each(addresses)('redacts an address: $name', ({text}) => {
    const out = scrubString(`Error: no balance of ${text}, try later`);
    expect(out).toMatch(
      /^Error: no balance of (bitcoincash:|0:)?\[REDACTED_(ADDRESS|HEX)\], try later$/,
    );
  });

  it('redacts call data, which has addresses in it', () => {
    const data = `0xa9059cbb${'0'.repeat(24)}${'ab'.repeat(20)}${'0'.repeat(
      64,
    )}`;
    expect(scrubString(`eth_call {"data":"${data}"} failed`)).toBe(
      'eth_call {"data":"[REDACTED_HEX]"} failed',
    );
  });

  it('redacts a phrase and a key given as a list', () => {
    const bytes = Array.from({length: 64}, (_, i) => i);
    expect(
      scrubObject({
        words: MNEMONIC.split(' '),
        parts: [0, 3, 6, 9].map(from =>
          MNEMONIC.split(' ')
            .slice(from, from + 3)
            .join(' '),
        ),
        bytes,
        array: Uint8Array.from(bytes),
        chains: ['bitcoin', 'ethereum'],
        steps: [1, 2, 3],
      }),
    ).toEqual({
      words: '[REDACTED_MNEMONIC]',
      parts: '[REDACTED_MNEMONIC]',
      bytes: '[REDACTED_KEY]',
      array: '[REDACTED_KEY]',
      chains: ['bitcoin', 'ethereum'],
      steps: [1, 2, 3],
    });
  });

  // So the SDK writes a Uint8Array before it asks the hooks.
  it('redacts them as an object of numbers and words', () => {
    const bytes = Array.from({length: 64}, (_, i) => i);
    expect(
      scrubObject({
        bytes: {...bytes},
        words: {...MNEMONIC.split(' ')},
        few: {...[1, 2, 3]},
      }),
    ).toEqual({
      bytes: '[REDACTED_KEY]',
      words: '[REDACTED_MNEMONIC]',
      few: {0: 1, 1: 2, 2: 3},
    });
  });

  it('redacts a phrase as single words in objects', () => {
    const words = MNEMONIC.split(' ');
    const extra = {
      list: words.map((word, id) => ({word, id})),
      fields: Object.fromEntries(words.map((word, i) => [`w${i}`, word])),
    };
    expect(scrubObject(extra)).toEqual({
      list: '[REDACTED_MNEMONIC]',
      fields: '[REDACTED_MNEMONIC]',
    });
    const usual = {
      chain_name: 'ethereum',
      symbol: 'ETH',
      step: 'verify',
      reason: 'The server did not answer in time',
      list: [{state: 'open'}, {state: 'closed'}],
      rows: Array.from({length: 12}, (_, id) => ({id, status: 'success'})),
      kinds: Array(12).fill('coin'),
    };
    expect(scrubObject(usual)).toEqual(usual);
  });

  it('keeps the site and the page of a link, not its fields', () => {
    expect(
      scrubString(
        'Failed to fetch https://app.test/send-funds/?amount=12.5&memo=rent. Falling back',
      ),
    ).toBe(
      'Failed to fetch https://app.test/send-funds/?[REDACTED] Falling back',
    );
    expect(scrubString('{"url":"kimlwallet://send?amount=5","a":1}')).toBe(
      '{"url":"kimlwallet://send?[REDACTED]","a":1}',
    );
    expect(scrubString('What is new? See https://app.test/swap')).toBe(
      'What is new? See https://app.test/swap',
    );
  });

  // Many servers have the key of their user in the address, and the errors of
  // the libraries name the address.
  it.each([
    ['https://node.test/v3/0123456789abcdef0123456789abcdef', 'v3/'],
    ['wss://node.test/v2/AbCdEfGhIjKlMnOpQrStUvWx12345678', 'v2/'],
    ['https://node.test/rpc/my-own-long-token_1/eth', 'rpc/'],
    ['https://node.test/AbCdEfGhIjKlMnOpQrStUvWxAbCdEfGh', ''],
  ])('hides the key in the address of a server: %s', (url, path) => {
    [
      `server response 403 (info={ "requestUrl": "${url}" })`,
      `Error: no answer from ${url}, next one`,
      JSON.stringify(JSON.stringify({url})),
    ].forEach(text => {
      const out = scrubString(text);
      expect(out).toContain(`://node.test/${path}[REDACTED`);
      expect(out).not.toContain(url.split('/').slice(-1)[0].slice(0, 20) + '1');
      expect(out).not.toMatch(/0123456789abcdef|AbCdEfGh|my-own-long/);
    });
  });

  it('hides the name and password in the address of a server', () => {
    expect(
      scrubString('no answer from https://me:pass1@node.test:8545/v3'),
    ).toBe('no answer from https://[REDACTED]@node.test:8545/v3');
  });

  it.each(['pa,ss1', 'pa;ss1', 'pa)ss1', "pa'ss1", 'pa@ss1', '(pa),;ss1'])(
    'hides a password whatever signs are in it: %s',
    password => {
      const url = `https://me:${password}@node.test/v3`;
      [`no answer from ${url}, next one`, JSON.stringify({url})].forEach(
        text => {
          const out = scrubString(text);
          expect(out).toContain('https://[REDACTED]@node.test/v3');
          expect(out).not.toMatch(/me:|pa|ss1/);
        },
      );
    },
  );

  it('hides the key in the host of a server', () => {
    const key = '0123456789abcdef0123456789abcdef';
    expect(
      scrubString(
        `403 (info={ "requestUrl": "https://${key}.eth.node.test" })`,
      ),
    ).toBe('403 (info={ "requestUrl": "https://[REDACTED].eth.node.test" })');
    expect(scrubString(`wss://me:pw@${key}.node.test:443/ws closed`)).toBe(
      'wss://[REDACTED]@[REDACTED].node.test:443/ws closed',
    );
  });

  // Signed tokens can be that long.
  it('hides a login, a query and a key also in a very long address', () => {
    const long = 'aB3_'.repeat(400);
    expect(scrubString(`at https://me:${long}@node.test/v3 (1)`)).toBe(
      'at https://[REDACTED]@node.test/v3 (1)',
    );
    expect(scrubString(`https://${long}@node.test/v3?key=Ab1`)).toBe(
      'https://[REDACTED]@node.test/v3?[REDACTED]',
    );
    expect(scrubString(`https://node.test/${long}?key=Ab1`)).toBe(
      'https://node.test/[REDACTED]?[REDACTED]',
    );
    expect(scrubString(`https://node.test/${long}/v2/${long}/v3`)).toBe(
      'https://node.test/[REDACTED]/v2/[REDACTED]/v3',
    );
  });

  it('takes no time for a long text full of links', () => {
    const texts = [
      'https://a:'.repeat(20000),
      `https://${'a'.repeat(200000)}`,
      `https://${'a@'.repeat(100000)}`,
      `https://a${'/a1b2c3d4e5f6a7b8c.'.repeat(20000)}`,
      `https://a/${'a1'.repeat(100000)}.b`,
      `https://a/a1b2c3d4e5f6a7b8c${'.'.repeat(200000)}b`,
    ];
    const start = Date.now();
    texts.forEach(text => scrubString(text));
    expect(Date.now() - start).toBeLessThan(2000);
  });

  it.each([
    'https://eth-mainnet.node.test/v2/rpc/binance_smart_chain',
    'https://app.test/_next/static/chunks/4bd1b696-f785427dddbba9fb.js:1:2345',
    'app:///_next/static/chunks/4bd1b696-f785427dddbba9fb.js',
    'https://app.test/wallets/send-funds and https://app.test/@name',
    '/v1/coins/get-staking-by-chain-v2',
  ])('keeps an address without a key: %s', url => {
    expect(scrubString(url)).toBe(url);
  });

  // Libraries repeat a key they cannot read.
  it.each([
    [
      'invalid BytesLike value (argument="value", value="KEY", code=INVALID_ARGUMENT)',
    ],
    ['Invalid hex string: KEY'],
    ['Invalid hex string "KEY"'],
    ['Invalid character in KEY'],
  ])('redacts a mistyped key in the text of a library: %s', text => {
    const key = `${'c3a1'.repeat(8)}o${'c3a1'.repeat(7)}`;
    [key, `0x${key}`, 'c3a1'.repeat(15), `${'c3a1'.repeat(15)}x`].forEach(
      value => {
        const out = scrubString(text.replace('KEY', value));
        expect(out).not.toContain('c3a1');
        expect(out).toContain('[REDACTED_');
        expect(out.startsWith(text.split('KEY')[0])).toBe(true);
        expect(out.endsWith(text.split('KEY')[1])).toBe(true);
      },
    );
  });

  it('keeps what else these texts say', () => {
    [
      'invalid BytesLike value (argument="value", value=null, code=INVALID_ARGUMENT)',
      'Invalid hex string: the site sent a text that the wallet cannot read here',
    ].forEach(text => expect(scrubString(text)).toBe(text));
  });

  it('redacts a mistyped address', () => {
    expect(
      scrubString(`no balance of 0x${'c3a1'.repeat(5)}o${'c3a1'.repeat(5)}`),
    ).toBe('no balance of [REDACTED_ADDRESS]');
  });

  it('names the Solana program that refused a transaction', () => {
    const program = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';
    expect(scrubString(`Program ${program} failed: 0x1771`)).toBe(
      `Program ${program} failed: 0x1771`,
    );
    expect(scrubString(`account ${program}`)).toBe(
      'account [REDACTED_ADDRESS]',
    );
  });

  it('is fast on a long text', () => {
    const started = Date.now();
    scrubString('a://'.repeat(25000));
    scrubString('a.'.repeat(50000));
    scrubString('{"n":1,2,3 , "a":"abandon Q7x"} \\"'.repeat(5000));
    scrubString(`1${' '.repeat(100000)}`);
    scrubString('a1'.repeat(100000));
    scrubString('ab '.repeat(50000));
    scrubString('https://a/'.repeat(20000));
    scrubString('hex string '.repeat(20000));
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe('scrubObject', () => {
  it('drops sensitive keys and axios-shaped keys', () => {
    const out = scrubObject({
      phrase: MNEMONIC,
      privateKey: HEX64,
      password: 'x',
      data: {anything: 1},
      headers: {Authorization: 'Bearer x'},
      config: {url: 'x'},
      chain: 'bitcoin',
    });
    expect(out).toEqual({chain: 'bitcoin'});
  });

  it('keeps allow-listed keys such as tx_hash', () => {
    const out = scrubObject(
      {tx_hash: HEX64, hash: HEX64},
      {allowKeys: ['tx_hash']},
    );
    expect(out.tx_hash).toBe(HEX64);
    expect(out.hash).toBeUndefined();
  });

  it('scrubs nested strings and arrays', () => {
    const out = scrubObject({a: {b: [`k ${HEX64}`, 'fine']}});
    expect(out.a.b[0]).toBe('k [REDACTED_HEX]');
    expect(out.a.b[1]).toBe('fine');
  });

  it('stops at the depth limit instead of recursing forever', () => {
    const cyclic = {};
    cyclic.self = cyclic;
    expect(() => scrubObject(cyclic)).not.toThrow();
  });

  it('passes primitives and null through', () => {
    expect(scrubObject(null)).toBe(null);
    expect(scrubObject('a')).toBe('a');
  });
});

describe('stripQuery', () => {
  it('keeps origin and path only', () => {
    expect(stripQuery('https://api.dokwallet.com/v1/coins?apiKey=abc#x')).toBe(
      'https://api.dokwallet.com/v1/coins',
    );
  });

  it('handles relative paths and garbage', () => {
    expect(stripQuery('/v1/coins?x=1')).toBe('/v1/coins');
    expect(stripQuery(undefined)).toBe(undefined);
  });
});

describe('record ids', () => {
  const UUID = '3f2b8c1e-7a4d-4e9b-9c2f-1d5e6a7b8c9d';
  const OBJECT_ID = '65a1f0c2b3d4e5f6a7b8c9d0';

  it('redacts UUIDs and 24-hex ids in text', () => {
    expect(scrubString(`GET /notification-subscriptions/${UUID} failed`)).toBe(
      'GET /notification-subscriptions/[REDACTED_ID] failed',
    );
    expect(scrubString(`{"userId":"${UUID}","_id":"${OBJECT_ID}"}`)).toBe(
      '{"userId":"[REDACTED_ID]","_id":"[REDACTED_ID]"}',
    );
    expect(scrubString(UUID.toUpperCase())).toBe('[REDACTED_ID]');
  });

  it('leaves the 32-hex Support ID and other hex lengths alone', () => {
    const supportId = '0123456789abcdef0123456789abcdef';
    expect(scrubString(`support ${supportId}`)).toBe(`support ${supportId}`);
    expect(scrubObject({'user.id': supportId})).toEqual({
      'user.id': supportId,
    });
    expect(scrubString('selector 0xa9059cbb')).toBe('selector 0xa9059cbb');
    expect(scrubString('a'.repeat(23))).toBe('a'.repeat(23));
    expect(scrubString('a'.repeat(25))).toBe('a'.repeat(25));
  });

  it('keeps an allow-listed tx_hash', () => {
    expect(scrubObject({tx_hash: HEX64}, {allowKeys: ['tx_hash']})).toEqual({
      tx_hash: HEX64,
    });
  });
});

describe('maskPathIds', () => {
  it('replaces id path segments with :id', () => {
    expect(
      maskPathIds(
        '/notification-subscriptions/3f2b8c1e-7a4d-4e9b-9c2f-1d5e6a7b8c9d',
      ),
    ).toBe('/notification-subscriptions/:id');
    expect(
      maskPathIds(
        'https://api.example.com/exchange-transactions/65a1f0c2b3d4e5f6a7b8c9d0',
      ),
    ).toBe('https://api.example.com/exchange-transactions/:id');
  });

  it('keeps other segments, the Support ID shape and non-strings', () => {
    expect(maskPathIds('/v1/coins/ethereum')).toBe('/v1/coins/ethereum');
    expect(maskPathIds('/x/0123456789abcdef0123456789abcdef')).toBe(
      '/x/0123456789abcdef0123456789abcdef',
    );
    expect(maskPathIds(undefined)).toBe(undefined);
  });
});
