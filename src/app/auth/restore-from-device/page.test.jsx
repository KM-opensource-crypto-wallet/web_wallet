/**
 * @jest-environment jsdom
 *
 * What the page says after a restore. The count holds only wallets the user can
 * see, so it is 0 when all of them are hidden with a code.
 *
 *   npx jest src/app/auth/restore-from-device
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {showToast} from 'utils/toast';
import RestoreFromDevice from './page';

let mockCounts;
jest.mock('react-redux', () => ({useDispatch: () => action => action}));
jest.mock('next/navigation', () => ({
  useRouter: () => ({replace: jest.fn()}),
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock('dok-wallet-blockchain-networks/redux/auth/authSlice', () => ({
  loadingOff: jest.fn(),
  loadingOn: jest.fn(),
}));
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => ({
  refreshCoins: jest.fn(),
}));
jest.mock('security/unlockFlow', () => ({}));
jest.mock('security/vaultRecovery', () => ({
  restoreFromVault: async () => mockCounts,
}));
jest.mock('redux/store', () => ({store: {getState: jest.fn()}}));
jest.mock('utils/postUnlockRoute', () => ({
  resolvePostUnlockRoute: () => ({route: '/', hasWallet: true}),
}));
jest.mock('utils/localStorageData', () => ({setLastActiveTime: jest.fn()}));
jest.mock('utils/toast', () => ({showToast: jest.fn()}));

const restore = async counts => {
  mockCounts = counts;
  render(<RestoreFromDevice />);
  fireEvent.change(document.querySelector('#password'), {
    target: {value: 'Secret123!'},
  });
  await act(async () => fireEvent.click(screen.getByText(/^Restore$/)));
  return showToast.mock.lastCall[0].message;
};

it.each([
  ['"Restored 0 wallets" when all are hidden', 0, /^Create or import a wallet/],
  ['"Restored 1 wallets"', 1, /^Restored 1 wallet\.$/],
])('never says %s', async (_, wallets, text) => {
  expect(await restore({wallets, skipped: 0, via: 'unlock'})).toMatch(text);
});

it('names what did not come back', async () => {
  expect(
    await restore({
      wallets: 2,
      skipped: 1,
      missingAddresses: [
        {
          chain_name: 'ethereum',
          derivePath: "m/44'/60'/7'/0/0",
          walletName: 'Restored wallet 2',
        },
      ],
      via: 'rebuild',
    }),
  ).toBe(
    "Restored 2 wallets. 1 could not be rebuilt. 1 address with its own path is missing. Add it again (Ethereum m/44'/60'/7'/0/0 in Restored wallet 2).",
  );
  // Nothing else names the paths.
  expect(showToast.mock.lastCall[0].autoHide).toBe(false);
});

it('closes by itself when nothing is missing', async () => {
  await restore({wallets: 1, skipped: 0, via: 'rebuild'});
  expect(showToast.mock.lastCall[0].autoHide).toBeUndefined();
});
