/**
 * @jest-environment jsdom
 *
 * A new currency drops the rates of every wallet, so every wallet gets new
 * ones: the open wallet first, then the others.
 *
 *   npx jest src/app/settings/local-currency
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import LocalCurrency from './page';

let mockCurrency;
const mockDispatched = [];
jest.mock('react-redux', () => ({
  useSelector: selector => selector(),
  useDispatch: () => async action => {
    mockDispatched.push(action);
  },
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/settings/settingsSelectors',
  () => ({getLocalCurrency: () => mockCurrency}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/settings/settingsSlice',
  () => ({setLocalCurrency: id => `currency ${id}`}),
);
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => ({
  refreshCoins: () => 'open wallet',
  refreshAllWalletsCoins: () => 'all wallets',
}));
jest.mock('data/currency', () => ({
  localCurrencyList: [
    {id: 'USD', label: 'Dollar'},
    {id: 'EUR', label: 'Euro'},
  ],
}));
jest.mock('components/GoBackButton', () => () => null);

const choose = async (label, currency) => {
  mockCurrency = 'USD';
  mockDispatched.length = 0;
  const {rerender} = render(<LocalCurrency />);
  mockCurrency = currency;
  await act(async () => fireEvent.click(screen.getByText(label)));
  await act(async () => rerender(<LocalCurrency />));
};

it('refreshes the open wallet, then all wallets', async () => {
  await choose('Euro', 'EUR');
  expect(mockDispatched).toEqual([
    'currency EUR',
    'open wallet',
    'all wallets',
  ]);
});

it('does nothing for the currency already set', async () => {
  await choose('Dollar', 'USD');
  expect(mockDispatched).toEqual([]);
});
