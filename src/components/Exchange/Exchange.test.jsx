/**
 * @jest-environment jsdom
 *
 * The swap button needs both coins. A coin that was switched off meanwhile is
 * gone from the form, but the amounts and provider of its quote are not.
 *
 *   npx jest src/components/Exchange/Exchange.test.jsx
 */
import React from 'react';
import {act, render, screen} from '@testing-library/react';
import Exchange from '.';

const mockCoin = symbol => ({
  _id: symbol,
  symbol,
  chain_name: 'ethereum',
  totalAmount: '5',
  decimal: 18,
});
let mockForm;
jest.mock('react-redux', () => ({
  useSelector: selector => selector(),
  useDispatch: () => () => {},
}));
jest.mock('next/navigation', () => ({useRouter: () => ({push: jest.fn()})}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    selectCurrentWalletClientId: () => 'w1',
    getCoinsOptions: () => [],
    selectVisibleWallets: () => [],
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/exchange/exchangeSelectors',
  () => ({
    getExchange: () => mockForm,
    getExchangeApproveLoading: () => false,
    getExchangePermitApproveLoading: () => false,
    selectProviderRows: () => [],
    selectIsQuoteFetching: () => false,
    selectQuoteError: () => null,
    selectQuoteFetchedAt: () => 1,
    selectLowestPairMinimum: () => null,
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/exchange/exchangeSlice',
  () => ({
    fetchPairMinimums: jest.fn(),
    fetchExchangeQuotes: jest.fn(),
    refreshExchangeFromBalance: jest.fn(),
    setExchangeFields: jest.fn(),
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/settings/settingsSelectors',
  () => ({getLocalCurrency: () => 'USD'}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice',
  () => ({setCurrentTransferSuccess: jest.fn()}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/extraData/extraDataSlice',
  () => ({setRouteStateData: jest.fn()}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/cryptoProviders/cryptoProvidersSelectors',
  () => ({getExchangeProviders: () => ''}),
);
jest.mock('data/currency', () => ({currencySymbol: {}}));
jest.mock('src/hooks/useAddressPoisoningCheck', () => () => ({}));
jest.mock('utils/toast', () => ({showToast: jest.fn()}));
jest.mock('components/DokDropdown', () => () => null);
jest.mock('components/ModalAddCoins', () => () => null);
jest.mock('components/ModalAllowanceInfo', () => () => null);
jest.mock('components/ModalPermitInfo', () => () => null);
jest.mock('components/ModalAddressPoisoningWarning', () => () => null);
jest.mock('./components/SwapCard', () => () => null);
jest.mock('./components/FlipButton', () => () => null);
jest.mock('./components/AmountChips', () => () => null);
jest.mock('./components/CoinSelectorSheet', () => () => null);
jest.mock('./components/ProviderList', () => () => null);
jest.mock('./components/SlippageEditor', () => () => null);

it.each([
  ['both coins', {}, false],
  ['no coin to receive', {selectedToAsset: {}}, true],
  ['no coin to pay with', {selectedFromAsset: {totalAmount: '5'}}, true],
])('with %s', async (_, form, isDisabled) => {
  mockForm = {
    selectedFromAsset: mockCoin('ETH'),
    selectedToAsset: mockCoin('BNB'),
    amountFrom: '1',
    amountTo: '3',
    lastQuotedAmount: '1',
    selectedExchangeChain: {title: 'Provider'},
    customOption: '',
    ...form,
  };
  await act(async () => render(<Exchange />));
  expect(screen.getByText(/^Next$/i).closest('button').disabled).toBe(
    isDisabled,
  );
  expect(!!screen.queryByText('Select the coins you want to swap.')).toBe(
    isDisabled,
  );
});
