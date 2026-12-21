/**
 * Google Analytics sees the route only, never ids from the address.
 *
 *   npx jest src/utils/analyticsPath.test.js
 */
import {analyticsPathOf} from 'utils/analyticsPath';

describe('analyticsPathOf', () => {
  it.each([
    ['/wallet/3f1c2a8e-1111-4222-8333-944455556666/home', '/wallet/:id/home'],
    [
      '/wallet/3f1c2a8e-1111-4222-8333-944455556666/home/send/eth_ethereum/transactions/0xabcdefabcdefabcdefabcdefabcdef',
      '/wallet/:id/home/send/eth_ethereum/transactions/:id',
    ],
    [
      '/wallet/w/home/send/x/transactions/https%3A%2F%2Fetherscan.io%2Ftx%2F0x1',
      '/wallet/w/home/send/x/transactions/:id',
    ],
    ['/settings?redirectRoute=%2Fwallet%2Fabc', '/settings'],
    ['/swap#top', '/swap'],
    ['/auth/login', '/auth/login'],
    ['/wallet/1234567/home', '/wallet/:id/home'],
  ])('%s → %s', (input, expected) => {
    expect(analyticsPathOf(input)).toBe(expected);
  });

  it('gives "/" for anything that is not a path', () => {
    expect(analyticsPathOf(undefined)).toBe('/');
    expect(analyticsPathOf('https://x.example/a')).toBe('/');
  });
});
