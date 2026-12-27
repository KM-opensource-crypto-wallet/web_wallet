/**
 * The route with the real operation check and the real registry of the shared
 * code. Only the Electrum client is replaced, so no connection is opened.
 */
import {ELECTRUM_QUERIES} from 'dok-wallet-blockchain-networks/service/electrum';
import {POST} from './route';

jest.mock('server-only', () => ({}), {virtual: true});
jest.mock('whitelabel/serverWhiteLabel', () => ({tagRequestScope: jest.fn()}));
jest.mock('dok-wallet-blockchain-networks/service/electrum', () => {
  const actual = jest.requireActual(
    'dok-wallet-blockchain-networks/service/electrum',
  );
  class FakeElectrumClient {
    constructor({servers}) {
      this.servers = servers;
      this.buffer = 'inner state';
    }
  }
  return {...actual, ElectrumClient: FakeElectrumClient};
});

const CLIENT_KEY = '__dokElectrumServerClient';

const post = body =>
  POST(
    new Request('http://localhost/api/bitcoin', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  );

afterEach(() => {
  jest.restoreAllMocks();
  delete globalThis[CLIENT_KEY];
});

describe('POST /api/bitcoin', () => {
  it.each(Object.keys(ELECTRUM_QUERIES))('answers %s', async op => {
    const query = jest
      .spyOn(ELECTRUM_QUERIES, op)
      .mockResolvedValue({asked: op});
    const payload = {
      isSandbox: false,
      txHex: '00',
      transactionId: 'ab'.repeat(32),
    };
    const res = await post({op, payload});
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ok: true, result: {asked: op}});
    expect(query).toHaveBeenCalledWith(globalThis[CLIENT_KEY], payload);
  });

  it.each([
    ['nope'],
    ['constructor'],
    ['__proto__'],
    ['toString'],
    ['valueOf'],
    ['hasOwnProperty'],
    [['constructor']],
    [['balances']],
    [null],
    [undefined],
    [7],
    [{}],
    [{toString: null}],
    [{toString: 1, valueOf: 1}],
  ])('refuses %p with a plain error', async op => {
    jest.spyOn(ELECTRUM_QUERIES, 'balances').mockResolvedValue({});
    await post({op: 'balances'});
    expect(globalThis[CLIENT_KEY].buffer).toBe('inner state');

    const res = await post({op, payload: {}});
    const text = await res.text();
    expect(res.status).toBe(400);
    expect(Object.keys(JSON.parse(text)).sort()).toEqual(['error', 'ok']);
    expect(text).not.toContain('inner state');
    expect(text).not.toContain('servers');
  });

  it.each([
    [{length: 10}],
    [{type: 'Buffer', data: [0]}],
    [['00']],
    [[0, 1]],
    [7],
    [true],
    [null],
    [undefined],
  ])('refuses a transaction that is not hex: %p', async txHex => {
    const query = jest.spyOn(ELECTRUM_QUERIES, 'broadcast');
    const res = await post({op: 'broadcast', payload: {txHex}});
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      ok: false,
      error: 'txHex must be hex',
    });
    expect(query).not.toHaveBeenCalled();
  });

  it.each([[null], [undefined], ['00'], [[]]])(
    'refuses a broadcast with the payload %p',
    async payload => {
      const query = jest.spyOn(ELECTRUM_QUERIES, 'broadcast');
      expect((await post({op: 'broadcast', payload})).status).toBe(400);
      expect(query).not.toHaveBeenCalled();
    },
  );

  it('refuses a payload before it reaches the client', async () => {
    const query = jest.spyOn(ELECTRUM_QUERIES, 'addressusage');
    const res = await post({
      op: 'addressusage',
      payload: {addresses: ['1'.repeat(1000)]},
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      ok: false,
      error: 'addresses is not valid',
    });
    expect(query).not.toHaveBeenCalled();
  });

  it('refuses an operation of many lists in each other', async () => {
    const res = await POST(
      new Request('http://localhost/api/bitcoin', {
        method: 'POST',
        body: `{"op":${'['.repeat(20000)}${']'.repeat(20000)}}`,
      }),
    );
    expect(res.status).toBeLessThan(503);
    expect((await res.json()).ok).toBe(false);
  });

  it('takes the largest standard transaction', async () => {
    const query = jest
      .spyOn(ELECTRUM_QUERIES, 'broadcast')
      .mockResolvedValue('id');
    const txHex = 'ab'.repeat(400000);
    const res = await post({op: 'broadcast', payload: {txHex}});
    expect(res.status).toBe(200);
    expect(query.mock.calls[0][1].txHex).toBe(txHex);
  });

  describe('size of a request', () => {
    const LIMIT = 1024 * 1024;
    const bodyOf = size => {
      const empty = JSON.stringify({op: 'feerate', payload: {x: ''}});
      return JSON.stringify({
        op: 'feerate',
        payload: {x: 'a'.repeat(size - empty.length)},
      });
    };
    const postText = (body, headers = {}) =>
      POST(
        new Request('http://localhost/api/bitcoin', {
          method: 'POST',
          body,
          headers,
          duplex: 'half',
        }),
      );
    let query;
    beforeEach(() => {
      query = jest.spyOn(ELECTRUM_QUERIES, 'feerate').mockResolvedValue(3);
    });

    it('takes a request of exactly the limit', async () => {
      expect((await postText(bodyOf(LIMIT))).status).toBe(200);
      expect(query).toHaveBeenCalledTimes(1);
    });

    it('refuses one byte more', async () => {
      const res = await postText(bodyOf(LIMIT + 1));
      expect(res.status).toBe(413);
      expect(res.headers.get('connection')).toBe('close');
      expect(await res.json()).toEqual({
        ok: false,
        error: 'request too large',
      });
      expect(query).not.toHaveBeenCalled();
    });

    it('refuses a declared size without reading the request', async () => {
      const res = await postText(bodyOf(100), {
        'content-length': String(LIMIT + 1),
      });
      expect(res.status).toBe(413);
      expect(query).not.toHaveBeenCalled();
    });

    it('stops reading a long request without a declared size', async () => {
      let sent = 0;
      const long = new ReadableStream({
        pull(controller) {
          if (sent >= 8 * LIMIT) {
            controller.close();
            return;
          }
          sent += 65536;
          controller.enqueue(new Uint8Array(65536).fill(97));
        },
      });
      expect((await postText(long)).status).toBe(413);
      expect(sent).toBeLessThan(2 * LIMIT);
    });

    it.each([['{'], ['']])('answers %p with an error as before', async body => {
      const res = await postText(body);
      expect(res.status).toBe(502);
      expect((await res.json()).ok).toBe(false);
      expect(query).not.toHaveBeenCalled();
    });
  });

  // The browser matches on the server's own wording after a broadcast.
  it('passes on the wording of a failed operation', async () => {
    jest
      .spyOn(ELECTRUM_QUERIES, 'broadcast')
      .mockRejectedValue(new Error('Transaction already in block chain'));
    const res = await post({op: 'broadcast', payload: {txHex: '00'}});
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({
      ok: false,
      op: 'broadcast',
      error: 'Transaction already in block chain',
    });
  });
});
