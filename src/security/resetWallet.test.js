/**
 * "Reset Wallet" removes every wallet of the account: the other open tabs stop
 * writing first, then connected sites and Lightning are let go, then the
 * wallets are removed and saved, and only then do the other tabs log in again.
 *
 *   npx jest src/security/resetWallet.test.js
 */
const mockSteps = [];
jest.mock('security/tabSync', () => ({
  TAB_MESSAGES: {RESET: 'reset', RESET_DONE: 'reset_done'},
  tellOtherTabs: type => mockSteps.push(`tell:${type}`),
}));
jest.mock('dok-wallet-blockchain-networks/service/walletconnect', () => ({
  disconnectAllWalletConnectSessions: async () => {
    mockSteps.push('walletConnect');
    throw new Error('offline');
  },
}));
jest.mock('myWallet/lightningSessions', () => ({
  disconnectAllLightning: async () => mockSteps.push('lightning'),
  removeLightningStorage: async () => mockSteps.push('delete:lightning'),
}));
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => ({
  resetWallet: () => ({type: 'wallets/resetWallet'}),
}));
jest.mock('redux/store', () => ({
  persistor: {flush: async () => mockSteps.push('save:list')},
  vaultSync: {flush: async () => mockSteps.push('save:vault')},
}));

import {
  createResetFollower,
  RESET_WAIT_MS,
  resetWalletAllTabs,
} from 'security/resetWallet';

describe('resetWalletAllTabs', () => {
  beforeEach(() => {
    mockSteps.length = 0;
  });

  it('tells the other tabs first, and that the reset is saved last', async () => {
    const dispatch = action =>
      typeof action === 'function'
        ? action(dispatch)
        : mockSteps.push(action.type);
    await resetWalletAllTabs()(dispatch);
    expect(mockSteps).toEqual([
      'tell:reset',
      'walletConnect',
      'lightning',
      'wallets/resetWallet',
      'save:list',
      'save:vault',
      'tell:reset_done',
      'delete:lightning',
    ]);
  });
});

describe('createResetFollower (the other tabs)', () => {
  const tick = () =>
    new Promise(resolve => jest.requireActual('timers').setImmediate(resolve));
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('stops at once and logs in again only once the reset is saved', async () => {
    const stop = jest.fn(async () => {});
    const goToLogin = jest.fn();
    const follower = createResetFollower({stop, goToLogin});

    follower.onReset();
    expect(stop).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(RESET_WAIT_MS - 1);
    await tick();
    expect(goToLogin).not.toHaveBeenCalled();

    follower.onResetDone();
    await tick();
    expect(goToLogin).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(RESET_WAIT_MS);
    await tick();
    expect(goToLogin).toHaveBeenCalledTimes(1);
  });

  it('logs in again after the wait when that tab never says it is saved', async () => {
    const goToLogin = jest.fn();
    const follower = createResetFollower({stop: async () => {}, goToLogin});
    follower.onReset();
    jest.advanceTimersByTime(RESET_WAIT_MS);
    await tick();
    expect(goToLogin).toHaveBeenCalledTimes(1);
  });

  it('leaves only once this tab has stopped writing', async () => {
    let stopped;
    const stop = () =>
      new Promise(resolve => {
        stopped = resolve;
      });
    const goToLogin = jest.fn();
    const follower = createResetFollower({stop, goToLogin});
    follower.onReset();
    follower.onResetDone();
    await tick();
    expect(goToLogin).not.toHaveBeenCalled();
    stopped();
    await tick();
    expect(goToLogin).toHaveBeenCalledTimes(1);
  });
});
