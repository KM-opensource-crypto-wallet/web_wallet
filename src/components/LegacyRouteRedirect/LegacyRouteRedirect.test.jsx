/**
 * @jest-environment jsdom
 *
 * A wallet can hold two tokens of one symbol on one network. The address of
 * the send page has only the symbol, and that page keeps the coin that is
 * open, so the one the link names is opened first.
 *
 *   npx jest LegacyRouteRedirect
 */
import React from 'react';
import {render} from '@testing-library/react';
import LegacyRouteRedirect from '.';
import {setCurrentCoin} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';

const mockToken = (_id, contractAddress) => ({
  _id,
  contractAddress,
  chain_name: 'ethereum',
  symbol: 'USDT',
  type: 'token',
  isInWallet: true,
});
const mockWallet = {coins: [mockToken('a', '0xaa'), mockToken('b', '0xbb')]};
const mockReplace = jest.fn();
const mockRouter = {replace: mockReplace};
let mockQuery;
jest.mock('react-redux', () => ({
  useDispatch: () => jest.fn(),
  useSelector: selector => selector(),
}));
jest.mock('next/navigation', () => ({
  usePathname: () => '/wallet/home/send/ethereum-usdt/send-funds',
  useRouter: () => mockRouter,
  useSearchParams: () => mockQuery,
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    hasVisibleWallet: () => true,
    selectCurrentCoin: () => mockWallet.coins[0],
    selectCurrentWallet: () => mockWallet,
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
jest.mock('dok-wallet-blockchain-networks/redux/auth/authSelectors', () => ({
  getHasAccount: () => true,
}));
jest.mock('components/Loading', () => () => null);
jest.mock('utils/toast', () => ({showToast: jest.fn()}));

const open = contract => {
  setCurrentCoin.mockClear();
  mockQuery = new URLSearchParams(`address=0x1&contract=${contract}`);
  render(<LegacyRouteRedirect />);
  expect(mockReplace.mock.lastCall[0]).toMatch(/ethereum-usdt\/send-funds\?/);
};

it('opens the token the link names', () => {
  open('0xbb');
  expect(setCurrentCoin).toHaveBeenCalledWith('b');
});

it('changes nothing when that token is open already', () => {
  open('0xaa');
  expect(setCurrentCoin).not.toHaveBeenCalled();
});
