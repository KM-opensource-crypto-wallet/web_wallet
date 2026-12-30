/**
 * The two coin lists that load more on scrolling: after a page that failed,
 * scrolling asks for that page again.
 *
 * @jest-environment jsdom
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {Provider} from 'react-redux';
import {configureStore} from '@reduxjs/toolkit';
import {currencySlice} from 'dok-wallet-blockchain-networks/redux/currency/currencySlice';
import {
  fetchCoinGroupAPI,
  fetchCurrenciesAPI,
} from 'dok-wallet-blockchain-networks/service/dokApi';
import TabAddCoinsGroup from 'components/TabAddCoinsGroup';
import TabAddCoins from '.';

jest.mock('dok-wallet-blockchain-networks/service/dokApi', () => ({
  fetchCoinGroupAPI: jest.fn(),
  fetchCurrenciesAPI: jest.fn(),
  getNewsAPI: jest.fn(),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    selectAllCoinsWalletByMnemonic: () => [],
    selectAllCoinWithIsInWalletSymbol: () => ({}),
    selectUserCoins: () => [],
    selectCurrentWallet: () => null,
  }),
);
jest.mock('utils/toast', () => ({showToast: jest.fn()}));
jest.mock('components/CryptoList', () => ({
  __esModule: true,
  default: ({list}) => <p data-testid='list'>{list.length}</p>,
}));
jest.mock('components/CryptoGroupList/CryptoGroupList', () => ({
  __esModule: true,
  default: ({list}) => <p data-testid='list'>{list.length}</p>,
}));
jest.mock('components/Loading', () => ({
  __esModule: true,
  default: () => null,
}));

const page = (...ids) => ({
  data: {data: ids.map(_id => ({_id, coins: []})), total: 6},
});
const settle = () =>
  act(async () => {
    for (let i = 0; i < 10; i++) {
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  });

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  // The scroller asks for nothing while it is not on the screen.
  jest
    .spyOn(HTMLElement.prototype, 'offsetParent', 'get')
    .mockImplementation(() => document.body);
});
afterEach(() => jest.restoreAllMocks());

it.each([
  ['coins', TabAddCoins, () => fetchCurrenciesAPI],
  ['groups', TabAddCoinsGroup, () => fetchCoinGroupAPI],
])('reads on after a page of %s that failed', async (_, List, request) => {
  request().mockResolvedValueOnce(page('a', 'b'));
  render(
    <Provider
      store={configureStore({
        reducer: {
          currency: currencySlice.reducer,
          wallets: (state = {}) => state,
        },
        middleware: gdm =>
          gdm({serializableCheck: false, immutableCheck: false}),
      })}>
      <List />
    </Provider>,
  );
  await settle();
  const shown = () => screen.getByTestId('list').textContent;
  const scroll = async () => {
    fireEvent.scroll(screen.getByTestId('list').parentNode.parentNode);
    await settle();
  };
  expect(shown()).toBe('2');
  request().mockRejectedValueOnce(new Error('offline'));
  await scroll();
  expect(shown()).toBe('2');
  request().mockResolvedValueOnce(page('c', 'd'));
  await scroll();
  expect(shown()).toBe('4');
});
