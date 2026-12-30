/**
 * @jest-environment jsdom
 *
 * The banner of a scan belongs to the wallet that is scanned, also while
 * another one is open: the page of that other one removes the coins found.
 *
 *   npx jest src/components/CoinSyncBanner
 */
import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import CoinSyncBanner from '.';

const mockPush = jest.fn();
let mockScannedWallet;
jest.mock('next/navigation', () => ({useRouter: () => ({push: mockPush})}));
jest.mock('react-redux', () => ({
  useDispatch: () => jest.fn(),
  useSelector: selector => selector(),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/coinSync/coinSyncSelectors',
  () => ({
    selectCoinSyncStatus: () => 'completed',
    selectCoinSyncProgress: () => ({totalCoins: 200, completedCoins: 200}),
    selectIsSyncing: () => false,
    selectIsCreatingWallets: () => false,
    selectIsFetching: () => false,
    selectSyncingWalletClientId: () => mockScannedWallet,
    selectSyncingWalletName: () => 'Scanned',
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/coinSync/coinSyncSlice',
  () => ({}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSlice',
  () => ({}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    selectCurrentWalletClientId: () => 'open',
    selectShouldShowCoinSyncBanner: () => true,
  }),
);

it.each([
  ['the scanned wallet, not of the open one', 'scanned', '/wallet/scanned/'],
  ['the open wallet when nothing was scanned', null, '/wallet/open/'],
])('opens the page of %s', (_, scanned, page) => {
  mockScannedWallet = scanned;
  render(<CoinSyncBanner />);
  fireEvent.click(screen.getByText('Scan Completed'));
  expect(mockPush.mock.lastCall[0]).toContain(page);
});
