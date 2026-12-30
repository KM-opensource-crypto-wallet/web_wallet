/**
 * @jest-environment jsdom
 *
 * Without the extra addresses a coin is the balance of its first address. The
 * one of the address before must not stay on the screen.
 *
 *   npx jest src/app/settings/derive-address
 */
import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import {showToast} from 'utils/toast';
import DeriveAddress from './page';

const mockWallet = {
  clientId: 'w2',
  walletName: 'Two',
  isEVMAddressesAdded: true,
};
const mockActions = [];
const mockDispatch = action =>
  typeof action === 'function'
    ? action(mockDispatch, () => ({wallets: {allWallets: []}, settings: {}}))
    : mockActions.push([action.type, action.meta?.arg ?? action.payload]);
jest.mock('react-redux', () => ({
  useDispatch: () => mockDispatch,
  useSelector: selector => selector(),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    selectCurrentWallet: () => ({clientId: 'w1'}),
    selectDerivableWallets: () => [mockWallet],
  }),
);
jest.mock('dok-wallet-blockchain-networks/cryptoChain', () => ({}));
// Needs TextEncoder at load, which jsdom lacks.
jest.mock(
  'dok-wallet-blockchain-networks/service/bitcoinHdAddress',
  () => ({}),
);
jest.mock('dok-wallet-blockchain-networks/service/coinMarketCap', () => ({
  getPrice: jest.fn(),
}));
jest.mock('myWallet/wallet.service', () => ({}));
jest.mock('next/image', () => () => null);
jest.mock('components/GoBackButton', () => () => null);
jest.mock('utils/toast', () => ({showToast: jest.fn()}));
jest.mock('whitelabel/whiteLabelInfo', () => ({getAppIcon: () => ''}));

it('does not leave the balances of the addresses that are switched off', () => {
  render(<DeriveAddress />);
  fireEvent.click(screen.getByRole('checkbox'));
  expect(mockActions.slice(0, 2)).toEqual([
    ['wallets/removeEVMDeriveAddresses', {clientId: 'w2'}],
    ['wallets/refreshCoins/pending', {walletClientId: 'w2'}],
  ]);
  expect(showToast.mock.calls[0][0].message).toContain('are not lost');
});
