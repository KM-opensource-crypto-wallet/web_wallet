/**
 * Which pages are shown only while the vault is unlocked.
 *
 *   npx jest src/utils/lockScreen.test.js
 */
import {isProtectedPath, loginPathFor} from 'utils/lockScreen';

describe('isProtectedPath', () => {
  it.each([
    '/home',
    '/wallet/abc/home/send/eth/transactions',
    '/settings',
    '/verify/verify-login',
    '/contact-us',
    '/wallets',
    '/authors',
    '/auth/reset-wallet',
    '/auth/create-wallet',
    '/auth/create-wallet/',
    '/auth/import-wallet',
    '/auth/import-wallet-by-private-key',
  ])('%s needs the vault unlocked', pathname => {
    expect(isProtectedPath(pathname)).toBe(true);
  });

  it.each([
    '/',
    '/auth',
    '/auth/login',
    '/auth/registration',
    '/auth/restore-from-device',
    '/auth/learn-reset/',
    '/auth/error',
    '/auth/error/',
    '/logout',
    '/logout/',
    '/masterclick-privacy-policy',
    '/masterclick-terms-conditions/',
    undefined,
    null,
  ])('%s does not', pathname => {
    expect(isProtectedPath(pathname)).toBe(false);
  });
});

describe('loginPathFor', () => {
  it('sends to login and back to the page afterwards', () => {
    expect(loginPathFor('/wallet/a b/home')).toBe(
      '/auth/login?redirectRoute=%2Fwallet%2Fa%20b%2Fhome',
    );
  });

  it('keeps the query of the page', () => {
    const query = new URLSearchParams({q: 'a&b', page: '2'});
    expect(loginPathFor('/wallet/a/home', query)).toBe(
      '/auth/login?q=a%26b&page=2&redirectRoute=%2Fwallet%2Fa%2Fhome',
    );
  });

  it('returns to the locked page, not to a redirect in its own query', () => {
    const query = new URLSearchParams({
      redirectRoute: '/settings/backup',
      tab: '1',
    });
    expect(loginPathFor('/wallet/w1/home', query)).toBe(
      '/auth/login?tab=1&redirectRoute=%2Fwallet%2Fw1%2Fhome',
    );
  });
});
