/**
 * @jest-environment jsdom
 *
 * The floating button of a running scan opens the page of the wallet that is
 * scanned: the page of another one removes the coins found.
 *
 *   npx jest src/components/CoinSyncWidget
 */
import React from 'react';
import {cleanup, fireEvent, render, screen} from '@testing-library/react';
import CoinSyncWidget from '.';

const mockPush = jest.fn();
let mockPath;
let mockOpenWallet;
jest.mock('next/navigation', () => ({
  useRouter: () => ({push: mockPush}),
  usePathname: () => mockPath,
}));
jest.mock('react-redux', () => ({
  useDispatch: () => jest.fn(),
  useSelector: selector => selector(),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/coinSync/coinSyncSelectors',
  () => ({
    selectShouldShowWidget: () => true,
    selectWidgetData: () => ({totalCoins: 200, completedCoins: 20}),
    selectSyncingWalletClientId: () => 'scanned',
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/coinSync/coinSyncSlice',
  () => ({syncAllCoins: {}}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({selectCurrentWalletClientId: () => mockOpenWallet}),
);

beforeEach(() => {
  mockPath = '/home/';
  mockPush.mockClear();
});
afterEach(cleanup);

it.each(['scanned', 'other'])(
  'opens the page of the scanned wallet while "%s" is open',
  openWallet => {
    mockOpenWallet = openWallet;
    render(<CoinSyncWidget />);
    fireEvent.click(screen.getByRole('button'));
    const [[page]] = mockPush.mock.calls;
    expect(page).toContain('/wallet/scanned/');
    // Not on that page itself.
    cleanup();
    mockPath = `${page}/`;
    const {container} = render(<CoinSyncWidget />);
    expect(container.innerHTML).toBe('');
  },
);
