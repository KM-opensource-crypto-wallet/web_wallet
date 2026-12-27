import {RESET_WALLET_ROUTE, resolvePostUnlockRoute} from './postUnlockRoute';

const params = entries => new URLSearchParams(entries);

const ORIGIN = 'https://wallet.example';
const realWindow = global.window;
beforeAll(() => {
  global.window = {location: {origin: ORIGIN}};
});
afterAll(() => {
  global.window = realWindow;
});

const state = (allWallets, currentWalletClientId = 'w1') => ({
  wallets: {allWallets, currentWalletClientId},
  sellCrypto: {},
});

describe('resolvePostUnlockRoute', () => {
  it('goes to the current wallet home when the unlocked store has wallets', () => {
    expect(
      resolvePostUnlockRoute(state([{clientId: 'w1'}]), params('')),
    ).toEqual({route: '/wallet/w1/home', hasWallet: true, replayed: false});
  });

  it('goes to reset-wallet only when the unlocked store has no wallets', () => {
    expect(resolvePostUnlockRoute(state([]), params(''))).toEqual({
      route: RESET_WALLET_ROUTE,
      hasWallet: false,
      replayed: false,
    });
    expect(resolvePostUnlockRoute({wallets: undefined}, params(''))).toEqual({
      route: RESET_WALLET_ROUTE,
      hasWallet: false,
      replayed: false,
    });
  });

  it('goes to reset-wallet when every wallet is hidden with a code', () => {
    const hidden = {clientId: 'h', hideSettings: {isHidden: true}};
    expect(
      resolvePostUnlockRoute(
        state([hidden], 'h'),
        params('redirectRoute=%2Fwallet%2Fh%2Fhome'),
      ),
    ).toEqual({route: RESET_WALLET_ROUTE, hasWallet: false, replayed: false});
    // A revealed one, or any other wallet, opens as before.
    expect(
      resolvePostUnlockRoute(
        state([{clientId: 'h', hideSettings: {isHidden: false}}], 'h'),
        params(''),
      ).route,
    ).toBe('/wallet/h/home');
    expect(
      resolvePostUnlockRoute(state([hidden, {clientId: 'w1'}]), params(''))
        .route,
    ).toBe('/wallet/w1/home');
  });

  it('replays redirectRoute and forwards the other query params', () => {
    expect(
      resolvePostUnlockRoute(
        state([{clientId: 'w1'}]),
        params('aid=abc&redirectRoute=%2Fwallet%2Fw1%2Fswap'),
      ),
    ).toEqual({
      route: '/wallet/w1/swap?aid=abc',
      hasWallet: true,
      replayed: true,
      resumesSale: false,
    });
  });

  it('keeps extra query params on the home route without replaying', () => {
    expect(
      resolvePostUnlockRoute(
        state([{clientId: 'w1'}], 'w2'),
        params('aid=abc'),
      ),
    ).toEqual({
      route: '/wallet/w2/home?aid=abc',
      hasWallet: true,
      replayed: false,
    });
  });

  it('re-encodes forwarded values so delimiters inside them stay data', () => {
    expect(
      resolvePostUnlockRoute(
        state([{clientId: 'w1'}]),
        params(
          'next=a%26b%3Dc%23d&tag=x&tag=y&redirectRoute=%2Fwallet%2Fw1%2Fswap%3Ffrom%3Deth',
        ),
      ),
    ).toEqual({
      route: '/wallet/w1/swap?from=eth&next=a%26b%3Dc%23d&tag=x&tag=y',
      hasWallet: true,
      replayed: true,
      resumesSale: false,
    });
  });

  it.each([
    ['an absolute external URL', 'https://evil.example/steal'],
    ['a protocol-relative URL', '//evil.example/steal'],
    ['a backslash host', '/\\evil.example/steal'],
    ['a javascript: URL', 'javascript:alert(1)'],
  ])('never replays %s; stays on the wallet home route', (_, redirect) => {
    expect(
      resolvePostUnlockRoute(
        state([{clientId: 'w1'}]),
        params({aid: 'abc', redirectRoute: redirect}),
      ),
    ).toEqual({
      route: '/wallet/w1/home?aid=abc',
      hasWallet: true,
      replayed: false,
    });
  });

  it('replays an absolute URL on this origin as its path', () => {
    expect(
      resolvePostUnlockRoute(
        state([{clientId: 'w1'}]),
        params({redirectRoute: `${ORIGIN}/wallet/w1/swap`}),
      ),
    ).toMatchObject({route: '/wallet/w1/swap', replayed: true});
  });

  it('tolerates a missing searchParams', () => {
    expect(resolvePostUnlockRoute(state([{clientId: 'w1'}]), null)).toEqual({
      route: '/wallet/w1/home',
      hasWallet: true,
      replayed: false,
    });
  });

  it('goes back to the confirm page of a sale the provider is waiting for', () => {
    const sale = (depositAddress, selectedFromWallet = {clientId: 'w1'}) =>
      resolvePostUnlockRoute(
        {
          ...state([{clientId: 'w1'}]),
          sellCrypto: {
            transferDetails: depositAddress ? {depositAddress} : null,
            requestDetails: {selectedFromWallet},
          },
        },
        params({redirectRoute: '/wallet/w1/sell-crypto/confirm/'}),
      );
    expect(sale('0xdeposit')).toMatchObject({
      route: '/wallet/w1/sell-crypto/confirm/',
      resumesSale: true,
    });
    // Paid already, or never finished at the provider.
    for (const other of [sale(null), sale('0xdeposit', null)]) {
      expect(other).toMatchObject({
        route: '/wallet/w1/sell-crypto',
        resumesSale: false,
      });
    }
  });

  // Their data is gone after a lock or a reload.
  it.each([
    ['/wallet/w1/swap/confirm', '/wallet/w1/swap'],
    ['/wallet/w1/swap/confirm/', '/wallet/w1/swap'],
    ['/wallet/w1/sell-crypto/confirm', '/wallet/w1/sell-crypto'],
    ['/wallet/w1/home/confirm-batch', '/wallet/w1/home'],
    [
      '/wallet/w1/home/send/eth/confirm-staking',
      '/wallet/w1/home/send/eth/staking-list',
    ],
    [
      '/wallet/w1/home/send/eth/create-staking',
      '/wallet/w1/home/send/eth/create-staking',
    ],
    [
      '/wallet/w1/home/send/eth/send-funds/transfer',
      '/wallet/w1/home/send/eth/send-funds',
    ],
    [
      '/wallet/w1/home/send/eth/transactions/update-transaction',
      '/wallet/w1/home/send/eth/transactions',
    ],
    ['/wallet/w1/swap', '/wallet/w1/swap'],
  ])('%s comes back to %s', (from, to) => {
    expect(
      resolvePostUnlockRoute(
        state([{clientId: 'w1'}]),
        params({redirectRoute: from}),
      ).route,
    ).toBe(to);
  });
});

describe('sameOriginUrl', () => {
  const {sameOriginUrl} = require('utils/postUnlockRoute');

  it('keeps a page of this wallet', () => {
    expect(sameOriginUrl('/settings?x=1')?.pathname).toBe('/settings');
    expect(sameOriginUrl(`${window.location.origin}/swap`)?.pathname).toBe(
      '/swap',
    );
  });

  it.each([
    'https://evil.example/login',
    '//evil.example/login',
    '/\\evil.example/login',
    '\\\\evil.example',
    'javascript:alert(1)',
    // Same origin, but the path they resolve to starts with `//`: pushed as
    // a path, the browser reads it as another host.
    '/.//evil.example/login',
    '/%2e//evil.example/login',
    '/./\\evil.example/login',
    '/a/..//evil.example/login',
    '',
    null,
  ])('refuses %p', raw => {
    expect(sameOriginUrl(raw)).toBeNull();
  });
});
