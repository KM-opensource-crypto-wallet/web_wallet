/**
 * The Google access token reaches the server's own Drive routes only, never
 * the session the browser reads.
 *
 *   npx jest src/whitelabel/serverAuthOptions.test.js
 */
jest.mock('next-auth/providers/google', () => jest.fn(options => options));
jest.mock('whitelabel/serverBrand', () => ({
  getBrandFromHost: jest.fn(() => 'dok'),
  getGoogleCredentials: jest.fn(() => ({clientId: 'c', clientSecret: 's'})),
}));

import {buildAuthOptions} from 'whitelabel/serverAuthOptions';

const token = {accessToken: 'ya29.token', error: undefined, name: 'User'};
const session = () => ({user: {name: 'x'}});

describe('session callback', () => {
  it('gives the server routes the access token', async () => {
    const out = await buildAuthOptions('wallet.example').callbacks.session({
      session: session(),
      token,
    });
    expect(out.accessToken).toBe('ya29.token');
  });

  it('leaves it out of the session the browser reads', async () => {
    const out = await buildAuthOptions('wallet.example', {
      exposeAccessToken: false,
    }).callbacks.session({session: session(), token});
    expect(out).not.toHaveProperty('accessToken');
    expect(JSON.stringify(out)).not.toContain('ya29');
    expect(out.user.name).toBe('User');
  });
});
