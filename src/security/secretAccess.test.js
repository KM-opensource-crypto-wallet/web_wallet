/**
 * The password check in front of secrets on web: a growing wait after 5
 * wrong passwords in a row.
 *
 *   npx jest src/security/secretAccess.test.js
 */
jest.mock('dok-wallet-blockchain-networks/security/vault', () => ({
  verifyPassword: jest.fn(),
}));

import * as vault from 'dok-wallet-blockchain-networks/security/vault';
import {
  __resetSecretAccessForTests,
  getSecretAccessWaitSeconds,
  verifySecretAccessPassword,
} from 'security/secretAccess';

let clock = 0;

describe('secret access (web)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    __resetSecretAccessForTests();
    clock = 1000;
    jest.spyOn(globalThis.performance, 'now').mockImplementation(() => clock);
    vault.verifyPassword.mockImplementation(
      async password => password === 'right',
    );
  });
  afterEach(() => jest.restoreAllMocks());

  it('waits after the fifth wrong password and checks nothing meanwhile', async () => {
    for (let i = 0; i < 4; i++) {
      expect((await verifySecretAccessPassword('wrong')).waitSeconds).toBe(0);
    }
    expect(await verifySecretAccessPassword('wrong')).toEqual({
      ok: false,
      waitSeconds: 30,
    });
    vault.verifyPassword.mockClear();
    expect((await verifySecretAccessPassword('right')).ok).toBe(false);
    expect(vault.verifyPassword).not.toHaveBeenCalled();
    jest.spyOn(Date, 'now').mockReturnValue(Date.UTC(2099, 0, 1));
    expect(getSecretAccessWaitSeconds()).toBe(30);
  });

  it('doubles the wait up to 5 minutes and starts again after the right password', async () => {
    const waits = [];
    for (let i = 0; i < 9; i++) {
      const {waitSeconds} = await verifySecretAccessPassword('wrong');
      waits.push(waitSeconds);
      clock += waitSeconds * 1000;
    }
    expect(waits).toEqual([0, 0, 0, 0, 30, 60, 120, 240, 300]);
    clock += 300 * 1000;
    expect(await verifySecretAccessPassword('right')).toEqual({ok: true});
    expect((await verifySecretAccessPassword('wrong')).waitSeconds).toBe(0);
  });

  it('a password that could not be checked is no wrong one', async () => {
    const broken = new Error('storage');
    vault.verifyPassword.mockRejectedValue(broken);
    for (let i = 0; i < 6; i++) {
      expect(await verifySecretAccessPassword('right')).toEqual({
        ok: false,
        waitSeconds: 0,
        error: broken,
      });
    }
  });
});
