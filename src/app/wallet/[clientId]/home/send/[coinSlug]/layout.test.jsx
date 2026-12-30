/**
 * @jest-environment jsdom
 *
 * The coin pages open for the coin in the address, however its symbol is
 * written there.
 *
 *   npx jest "\[coinSlug\]/layout"
 */
import React from 'react';
import {render, screen} from '@testing-library/react';
import CoinScopedLayout from './layout';

let mockCoin;
let mockSlug;
const mockDispatch = jest.fn();
const mockReplace = jest.fn();
jest.mock('react-redux', () => ({
  useDispatch: () => mockDispatch,
  useSelector: selector => selector(),
}));
jest.mock('next/navigation', () => ({
  useParams: () => ({clientId: 'w1', coinSlug: mockSlug}),
  useRouter: () => ({replace: mockReplace}),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    selectAllWallets: () => [{clientId: 'w1', coins: [mockCoin]}],
    selectCurrentCoin: () => mockCoin,
    selectCurrentWalletClientId: () => 'w1',
  }),
);
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => ({
  refreshCurrentCoin: jest.fn(),
  setCurrentCoin: jest.fn(),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/walletConnect/walletConnectSelectors',
  () => ({isReduxStoreLoaded: () => true}),
);
jest.mock('components/Loading', () => () => 'loading');

it.each([
  ['$WIF', 'solana-%24wif'],
  ['LP/USD', 'solana-lp%2fusd'],
])('does not load for ever for %s', (symbol, slug) => {
  mockCoin = {_id: 'c1', chain_name: 'solana', symbol, isInWallet: true};
  mockSlug = slug;
  render(<CoinScopedLayout>the coin page</CoinScopedLayout>);
  expect(screen.queryByText('the coin page')).not.toBeNull();
  // Choosing the coin again would only ask the network once more.
  expect(mockDispatch).not.toHaveBeenCalled();
  expect(mockReplace).not.toHaveBeenCalled();
});
