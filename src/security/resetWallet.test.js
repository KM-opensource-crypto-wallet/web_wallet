/**
 * "Reset Wallet" removes every wallet of the account: the other open tabs stop
 * writing first, then connected sites and Lightning are let go, then the
 * wallets are removed.
 *
 *   npx jest src/security/resetWallet.test.js
 */
const mockSteps = [];
jest.mock('security/tabSync', () => ({
  TAB_MESSAGES: {RESET: 'reset'},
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
}));
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => ({
  resetWallet: () => ({type: 'wallets/resetWallet'}),
}));

import {resetWalletAllTabs} from 'security/resetWallet';

describe('resetWalletAllTabs', () => {
  beforeEach(() => {
    mockSteps.length = 0;
  });

  it('tells the other tabs first and removes the wallets last', async () => {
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
    ]);
  });
});
