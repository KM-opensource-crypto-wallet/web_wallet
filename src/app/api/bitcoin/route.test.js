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
    const res = await post({op, payload: {isSandbox: false}});
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ok: true, result: {asked: op}});
    expect(query).toHaveBeenCalledWith(globalThis[CLIENT_KEY], {
      isSandbox: false,
    });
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
