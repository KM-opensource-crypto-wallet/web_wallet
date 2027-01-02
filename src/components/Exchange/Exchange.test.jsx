/**
 * @jest-environment jsdom
 *
 * The swap button needs both coins. A coin that was switched off meanwhile is
 * gone from the form, but the amounts and provider of its quote are not.
 *
 *   npx jest src/components/Exchange/Exchange.test.jsx
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {
  calculateExchange,
  checkSwapOrder,
  estimateExchangeFee,
  fetchSwapMaxAmount,
  setExchangeFields,
} from 'dok-wallet-blockchain-networks/redux/exchange/exchangeSlice';
import {getSlippageProblem} from 'dok-wallet-blockchain-networks/helper/slippage';
import Exchange from '.';

const mockCoin = symbol => ({
  _id: symbol,
  symbol,
  chain_name: 'ethereum',
  totalAmount: '5',
  decimal: 18,
});
let mockForm;
let mockWallets = [];
let mockFlip;
let mockSelectFraction;
let mockReadsPermit = false;
let mockMaxAmount;
const mockDispatch = action => action;
jest.mock('react-redux', () => ({
  useSelector: selector => selector(),
  useDispatch: () => mockDispatch,
}));
const mockPush = jest.fn();
jest.mock('next/navigation', () => ({useRouter: () => ({push: mockPush})}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    selectCurrentWalletClientId: () => 'w1',
    getCoinsOptions: () => [],
    selectVisibleWallets: () => mockWallets,
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/exchange/exchangeSelectors',
  () => ({
    getExchange: () => mockForm,
    getExchangeApproveLoading: () => false,
    getExchangePermitApproveLoading: () => false,
    getExchangePermitAllowanceLoading: () => mockReadsPermit,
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
    calculateExchange: jest.fn(),
    checkSwapOrder: jest.fn(() => true),
    estimateExchangeFee: jest.fn(),
    fetchPairMinimums: jest.fn(),
    fetchExchangeQuotes: jest.fn(),
    fetchSwapMaxAmount: jest.fn(() => ({unwrap: async () => mockMaxAmount()})),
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
jest.mock(
  './components/SwapCard',
  () =>
    ({children}) =>
      children || null,
);
jest.mock('./components/FlipButton', () => props => {
  mockFlip = props.onPress;
  return null;
});
jest.mock('./components/AmountChips', () => props => {
  mockSelectFraction = props.onSelectFraction;
  return null;
});
jest.mock('./components/CoinSelectorSheet', () => () => null);
jest.mock('./components/ProviderList', () => () => null);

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

// jsdom does not have it.
global.structuredClone ??= value => JSON.parse(JSON.stringify(value));
const open = () => act(async () => render(<Exchange />));
const isLocked = () => !!document.querySelector('[inert]');
const submit = () =>
  act(async () => fireEvent.click(screen.getByText(/^Next$/i)));

// The same coins in two wallets; "open" is the one on the screen.
const address = (clientId, symbol) => `${clientId}-${symbol}`;
const walletWith = clientId => ({
  clientId,
  walletName: clientId,
  coins: ['ETH', 'BNB'].map(symbol => ({
    ...mockCoin(symbol),
    address: address(clientId, symbol),
    isInWallet: true,
  })),
});
const option = symbol => ({
  value: symbol,
  options: {symbol, chain_name: 'ethereum'},
});
const pickedForm = extra => ({
  selectedCoinFromOptions: option('ETH'),
  selectedCoinToOptions: option('BNB'),
  selectedFromAsset: {...mockCoin('ETH'), address: address('other', 'ETH')},
  selectedFromWallet: {clientId: 'other'},
  selectedToAsset: {...mockCoin('BNB'), address: address('other', 'BNB')},
  openWalletClientId: 'w1',
  amountFrom: '1',
  amountTo: '3',
  lastQuotedAmount: '1',
  selectedExchangeChain: {title: 'Provider'},
  customOption: '',
  ...extra,
});
// What the screen stored last for the two sides of the swap.
const stored = () => {
  const fields = Object.assign(
    {},
    ...setExchangeFields.mock.calls.map(([payload]) => payload),
  );
  return [fields.selectedFromWallet?.clientId, fields.selectedToAsset?.address];
};

describe('the wallets picked for a swap', () => {
  beforeEach(() => {
    mockWallets = [walletWith('w1'), walletWith('other')];
    setExchangeFields.mockClear();
  });

  it('stay picked when the screen opens again', async () => {
    mockForm = pickedForm();
    await open();
    expect(stored()).toEqual(['other', 'other-BNB']);
  });

  it('are taken from the open wallet once another one was opened', async () => {
    mockForm = pickedForm({openWalletClientId: 'other'});
    await open();
    expect(stored()).toEqual(['w1', 'w1-BNB']);
  });

  it('change sides with the coins', async () => {
    mockForm = pickedForm({
      selectedToAsset: {...mockCoin('BNB'), address: address('w1', 'BNB')},
    });
    await open();
    setExchangeFields.mockClear();
    await act(async () => mockFlip());
    expect(stored()).toEqual(['w1', 'other-ETH']);
  });
});

describe('the slippage', () => {
  const openField = async () => {
    fireEvent.click(screen.getByLabelText('Edit slippage tolerance'));
    return document.activeElement;
  };

  it('is not accepted, and nothing is ordered, with a value out of range', async () => {
    calculateExchange.mockReset().mockReturnValue({unwrap: async () => null});
    setExchangeFields.mockClear();
    mockForm = pickedForm({slippage: '1'});
    await open();
    const field = await openField();
    fireEvent.change(field, {target: {value: '80'}});
    // As in a browser: the press on Next leaves the field first.
    await act(async () => fireEvent.blur(field));
    expect(screen.getAllByText(getSlippageProblem('80')).length).toBe(2);
    await submit();
    expect(calculateExchange).not.toHaveBeenCalled();
    fireEvent.change(field, {target: {value: '1'}});
    await act(async () => fireEvent.blur(field));
    await submit();
    expect(calculateExchange).toHaveBeenCalledTimes(1);
  });

  it('can be changed back also when no provider can swap with it', async () => {
    mockForm = pickedForm({slippage: '0.01', selectedExchangeChain: null});
    await open();
    expect(screen.getByText('0.01%')).toBeTruthy();
  });
});

// After the token approval: the Permit2 allowance is read from a node.
it('locks the form while the second approval is looked up', async () => {
  mockForm = pickedForm();
  mockReadsPermit = true;
  await open();
  mockReadsPermit = false;
  expect(isLocked()).toBe(true);
});

it('locks the form while the order is made', async () => {
  let answer;
  calculateExchange.mockReturnValue({
    unwrap: () =>
      new Promise(resolve => {
        answer = resolve;
      }),
  });
  mockForm = pickedForm();
  await open();
  expect(isLocked()).toBe(false);
  await submit();
  expect(isLocked()).toBe(true);
  await act(async () => answer(null));
  expect(isLocked()).toBe(false);
});

// Another payment can be opened while the order or its approval is made.
it.each([
  ['opens the confirm page of its order', true],
  ['opens nothing once another payment took its place', false],
])('%s', async (_, isOrderOpen) => {
  [mockPush, estimateExchangeFee].forEach(mock => mock.mockClear());
  calculateExchange.mockReturnValue({unwrap: async () => ({})});
  checkSwapOrder.mockReturnValue(isOrderOpen);
  mockForm = pickedForm();
  await open();
  await submit();
  expect(mockPush).toHaveBeenCalledTimes(isOrderOpen ? 1 : 0);
  expect(estimateExchangeFee).toHaveBeenCalledTimes(isOrderOpen ? 1 : 0);
});

// The network keeps a part of the balance in the account (XRP, Stellar).
describe('a coin with a part that must stay', () => {
  const xrp = {...mockCoin('XRP'), totalAmount: '20', minimumBalance: '1.2'};
  const form = amountFrom => ({
    selectedFromAsset: xrp,
    selectedToAsset: mockCoin('BNB'),
    amountFrom,
    amountTo: '3',
    lastQuotedAmount: amountFrom,
    selectedExchangeChain: {title: 'Provider'},
    customOption: '',
  });
  const NOTE =
    "You don't have enough XRP. Your balance is 20 XRP. 1.2 XRP must stay in the account.";

  it.each([
    ['18.8', false],
    ['18.9', true],
  ])('swaps %s: refused %s', async (amountFrom, isRefused) => {
    mockForm = form(amountFrom);
    await open();
    expect(!!screen.queryByText(NOTE)).toBe(isRefused);
  });

  const selectFraction = async (fraction, asset = xrp) => {
    mockForm = {...form('1'), selectedFromAsset: asset};
    await open();
    setExchangeFields.mockClear();
    await act(async () => mockSelectFraction(fraction));
  };
  const filledIn = amountFrom =>
    expect(setExchangeFields).toHaveBeenCalledWith(
      expect.objectContaining({amountFrom}),
    );

  it('fills in only what can be sent', async () => {
    await selectFraction(0.5);
    filledIn('9.4');
  });

  it('asks for the largest amount, which keeps the fee back', async () => {
    mockMaxAmount = () => '18.799988';
    await selectFraction(1);
    filledIn('18.799988');
  });

  it('changes nothing when the coin changed while it asked', async () => {
    mockMaxAmount = () => null;
    await selectFraction(1);
    expect(setExchangeFields).not.toHaveBeenCalled();
    mockMaxAmount = () => {
      throw new Error('stopped');
    };
    await selectFraction(1);
    expect(setExchangeFields).not.toHaveBeenCalled();
  });

  it('fills in a whole token balance at once', async () => {
    fetchSwapMaxAmount.mockClear();
    const token = {...mockCoin('USDT'), type: 'token', totalAmount: '7.5'};
    await selectFraction(1, {...token, decimal: 6});
    filledIn('7.5');
    await selectFraction(1, {...token, decimal: 0});
    filledIn('7');
    expect(fetchSwapMaxAmount).not.toHaveBeenCalled();
  });
});
