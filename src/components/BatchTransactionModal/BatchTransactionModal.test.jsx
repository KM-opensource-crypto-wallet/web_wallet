/**
 * @jest-environment jsdom
 *
 * "Next" sends the payments on the list, so the list never holds those of an
 * earlier request.
 *
 *   npx jest src/components/BatchTransactionModal
 */
import React from 'react';
import {act, render, screen} from '@testing-library/react';
import {configureStore} from '@reduxjs/toolkit';
import {Provider} from 'react-redux';
import {batchTransactionSlice} from 'dok-wallet-blockchain-networks/redux/batchTransaction/batchTransactionSlice';
import BatchTransactionModal from '.';

jest.mock('next/navigation', () => ({
  useParams: () => ({clientId: 'w1'}),
  useRouter: () => ({push: jest.fn()}),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    selectCurrentWallet: () => ({clientId: 'w1', coins: []}),
    selectCurrentWalletClientId: () => 'w1',
  }),
);
jest.mock('dok-wallet-blockchain-networks/service/wallet.service', () => ({
  fetchBatchTransactionBalances: async () => ({ethereum_eth_0xme_: '5'}),
}));
jest.mock('dok-wallet-blockchain-networks/service/coinMarketCap', () => ({
  getPrice: async () => ({ETH: 2000}),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/settings/settingsSelectors',
  () => ({getLocalCurrency: () => 'USD'}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice',
  () => ({}),
);
jest.mock('utils/toast', () => ({showToast: jest.fn()}));
jest.mock('components/DokDropdown', () => () => null);
jest.mock('components/Loading', () => () => null);
jest.mock(
  'components/BatchTransactionItem',
  () =>
    function Item({item}) {
      return <p>{item.transactionId}</p>;
    },
);

const payment = {
  transactionId: 'pay-the-shop',
  chain_name: 'ethereum',
  coinInfo: {chain_name: 'ethereum', address: '0xme', symbol: 'ETH'},
  transferData: {amount: '1'},
};
const unreadable = {
  get coinInfo() {
    throw new Error('unreadable');
  },
};
const next = () => screen.getByText('Next').closest('button');

it('does not keep the payments of before when the list cannot be loaded', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  const store = configureStore({
    reducer: {batchTransaction: batchTransactionSlice.reducer},
    middleware: get => get({serializableCheck: false, immutableCheck: false}),
  });
  const listOf = transactions => (
    <Provider store={store}>
      <BatchTransactionModal isVisible transactions={transactions} />
    </Provider>
  );
  const {rerender} = render(listOf([payment]));
  await act(async () => {});
  expect(screen.queryByText('pay-the-shop')).not.toBeNull();
  expect(next().disabled).toBe(false);
  await act(async () => rerender(listOf([unreadable])));
  expect(screen.queryByText('pay-the-shop')).toBeNull();
  expect(next().disabled).toBe(true);
});
