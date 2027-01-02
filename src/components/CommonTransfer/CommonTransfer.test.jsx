/**
 * @jest-environment jsdom
 *
 * The confirm screen keeps asking for the fee: also when the first answer
 * failed, never while the user types a fee of their own or the password.
 *
 *   npx jest src/components/CommonTransfer
 */
import React from 'react';
import {act, cleanup, fireEvent, render, screen} from '@testing-library/react';
import {BATCH_PERMISSION_NOTE} from 'dok-wallet-blockchain-networks/helper/evmTxReview';
import {calculateEstimateFee} from 'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice';
import {getOrderForm} from 'dok-wallet-blockchain-networks/helper/orderFunds';
import {setTransferDetails} from 'dok-wallet-blockchain-networks/redux/sellCrypto/sellCryptoSlice';
import {sendFunds} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';
import CommonTransfer from '.';

const mockState = {};
const mockFeesType = {current: 'recommended'};
let mockConfirm;

jest.mock('react-redux', () => ({
  useSelector: selector => selector(),
  useDispatch: () => action => action,
  useStore: () => ({getState: () => mockState}),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSelector',
  () => ({
    getTransferData: () => mockState.transferData,
    getTransferDataCustomError: () => mockState.customError,
    getTransferDataFeeSuccess: () => mockState.success,
    getTransferDataLoading: () => mockState.isLoading,
    getTransferDataSubmitting: () => false,
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice',
  () => ({
    calculateEstimateFee: jest.fn(() => ({unwrap: async () => null})),
    fetchTokenTransferFee: jest.fn(),
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    getBalanceForNativeCoin: () => '5',
    getCurrentWalletPhrase: () => 'phrase',
    getFailedTransaction: () => null,
  }),
);
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => ({
  sendFunds: jest.fn(),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/extraData/extraSelectors',
  () => ({
    getRouteStateData: () => ({
      transfer: {
        fromScreen: mockState.fromScreen,
        isStakingRewards: mockState.isStakingRewards,
        isDeactivateStaking: mockState.isDeactivateStaking,
      },
    }),
  }),
);
jest.mock('next/navigation', () => ({useRouter: () => ({push: jest.fn()})}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/settings/settingsSelectors',
  () => ({getLocalCurrency: () => 'USD'}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/sellCrypto/sellCryptoSelectors',
  () => ({getSellCryptoRequestDetails: () => null}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/sellCrypto/sellCryptoSlice',
  () => ({setTransferDetails: jest.fn()}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/exchange/exchangeSelectors',
  () => ({
    getExchange: () => mockState.exchange ?? null,
    selectExchangeAmountFrom: () => null,
    selectExchangeAmountTo: () => null,
    selectExchangeFromAsset: () => null,
    selectExchangeFromWallet: () => null,
    selectExchangeLoading: () => false,
    selectExchangeToAddress: () => null,
    selectExchangeToAsset: () => null,
    selectExchangeToName: () => null,
    selectSelectedExchangeChain: () => null,
  }),
);
jest.mock('dok-wallet-blockchain-networks/cryptoChain', () => ({}));
jest.mock('src/hooks/useHederaAccount', () => ({
  useHederaRecipientLookup: () => ({}),
}));
jest.mock('src/hooks/useAdvancedFees', () => () => ({
  sheetProps: {},
  feesOptions: [],
  selectedFeesTypeRef: mockFeesType,
  isCustomFeesValid: true,
}));
jest.mock('components/ModalConfirmTransaction', () => props => {
  mockConfirm = props;
  return null;
});
jest.mock('components/AdvancedFeesSheet', () => () => null);
jest.mock('components/PageTitle', () => () => null);
jest.mock('data/currency', () => ({currencySymbol: {USD: '$'}}));
jest.mock('components/Loading', () => () => null);
jest.mock('components/ValidatorItem', () => () => null);
jest.mock('components/BatchTransactionItem', () => () => null);
jest.mock('components/DuplicateTransactionModal', () => () => null);
jest.mock('utils/toast', () => ({showToast: jest.fn()}));
const TICK = 10000;
let page;
const open = async (state, fromScreen = 'SendFunds') => {
  Object.assign(
    mockState,
    {
      transferData: {
        currentCoin: {
          symbol: 'ETH',
          chain_name: 'ethereum',
          address: '0xme',
          currencyRate: '2000',
        },
        amount: '2',
        transactionFee: '0.1',
        toAddress: '0xto',
      },
      success: false,
      isLoading: false,
      customError: null,
      fromScreen,
      isStakingRewards: false,
      isDeactivateStaking: false,
    },
    state,
  );
  await act(async () => {
    page = render(<CommonTransfer />);
  });
};
const change = async state => {
  Object.assign(mockState, state);
  await act(async () => page.rerender(<CommonTransfer />));
};
const confirm = () => page.getByText('Send').closest('button');
const wait = ms => act(async () => jest.advanceTimersByTime(ms));
beforeEach(() => {
  jest.useFakeTimers();
  mockFeesType.current = 'recommended';
  calculateEstimateFee.mockClear();
});
afterEach(() => {
  cleanup();
  jest.useRealTimers();
});

it('asks for the fee again and again, without a toast for each failure', async () => {
  await open({success: true});
  await wait(TICK);
  expect(calculateEstimateFee).toHaveBeenCalledTimes(1);
  expect(calculateEstimateFee.mock.lastCall[0]).toMatchObject({
    amount: '2',
    isRefresh: true,
  });
  await wait(TICK);
  expect(calculateEstimateFee).toHaveBeenCalledTimes(2);
});

it('asks again when the first answer failed, and opens when one comes', async () => {
  await open({isLoading: true});
  await wait(TICK);
  expect(calculateEstimateFee).not.toHaveBeenCalled();
  await change({isLoading: false, customError: 'No answer from the network'});
  await wait(TICK);
  expect(calculateEstimateFee).toHaveBeenCalledTimes(1);
  await change({success: true, customError: null});
  expect(screen.queryByText('-2 ETH')).not.toBeNull();
});

it('stays open when an answer is dropped because a newer one was asked', async () => {
  await open({success: true});
  // The mocked thunk answers null, as a dropped one does.
  await wait(TICK);
  expect(screen.queryByText('-2 ETH')).not.toBeNull();
});

it('says what a batch switches on, and only a batch', async () => {
  await open({success: true}, 'BatchTransaction');
  expect(screen.queryByText(BATCH_PERMISSION_NOTE)).not.toBeNull();
  cleanup();
  await open({success: true});
  expect(screen.queryByText(BATCH_PERMISSION_NOTE)).toBeNull();
});

it('does not ask for a payment that was refused before this screen', async () => {
  await open({transferData: {}, customError: 'The wallet is gone'});
  await wait(3 * TICK);
  expect(calculateEstimateFee).not.toHaveBeenCalled();
});

it('asks once for a vote', async () => {
  await open({success: false}, 'VoteStaking');
  await wait(3 * TICK);
  expect(calculateEstimateFee).not.toHaveBeenCalled();
});

it.each([
  ['goes on after the password window closes', 'recommended', 1],
  ['stays quiet with a fee of the user', 'custom', 0],
])('%s', async (_, feesType, asked) => {
  await open({success: true});
  mockFeesType.current = feesType;
  await act(async () => mockConfirm.hideModal());
  await wait(TICK);
  expect(calculateEstimateFee).toHaveBeenCalledTimes(asked);
});

it('stays quiet with a fee of the user after a send that did not go out', async () => {
  await open({success: true});
  mockFeesType.current = 'custom';
  // Nothing was confirmed on this screen, so the send stops before it starts.
  await act(async () => {
    const done = mockConfirm.onSuccess();
    jest.advanceTimersByTime(300);
    await done;
  });
  await wait(TICK);
  expect(calculateEstimateFee).not.toHaveBeenCalled();
});

it.each([
  ['SellCrypto', 1],
  ['SendFunds', 0],
])(
  'a sale that is paid never comes back after a lock (%s)',
  async (from, times) => {
    setTransferDetails.mockClear();
    sendFunds.mockClear();
    await open({success: true}, from);
    await change({
      transferData: {...mockState.transferData, fiatEstimateFee: '1'},
    });
    expect(setTransferDetails).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(confirm()));
    await act(async () => {
      const done = mockConfirm.onSuccess();
      jest.advanceTimersByTime(300);
      await done;
    });
    expect(sendFunds).toHaveBeenCalledTimes(1);
    expect(sendFunds.mock.calls[0][0]).toMatchObject({to: '0xto', amount: '2'});
    expect(setTransferDetails).toHaveBeenCalledTimes(times);
    if (times) {
      expect(setTransferDetails).toHaveBeenCalledWith(null);
    }
  },
);

it('counts the coins of a sale in the total, not only the fee', async () => {
  await open({success: true}, 'SellCrypto');
  mockState.transferData = {
    ...mockState.transferData,
    fiatEstimateFee: '1',
  };
  await change({});
  expect(document.body.textContent).toContain('4001.00');
});

// COMP for staked USDC: it comes in, and the rate of USDC says nothing about it.
it('shows a reward as an income in its own coin', async () => {
  await open({success: true, isStakingRewards: true}, 'Staking');
  await change({
    transferData: {
      ...mockState.transferData,
      fiatEstimateFee: '1',
      rewardSymbol: 'COMP',
    },
  });
  page.getByText('+2 COMP');
  page.getByText('COMP');
  page.getByText('$1.00');
  expect(page.queryByText('$4000.00')).toBeNull();
});

it('does not count the coins that come back as a cost', async () => {
  await open({success: true, isDeactivateStaking: true}, 'Staking');
  await change({
    transferData: {...mockState.transferData, fiatEstimateFee: '1'},
  });
  page.getByText('+2 ETH');
  page.getByText('$1.00');
  expect(page.queryByText('$4001.00')).toBeNull();
});

it('keeps the form when a swap does not fit, so that the fee can be lowered', async () => {
  const problem = 'You can send up to 1.9 ETH.';
  const orderFunds = {balance: '2', symbol: 'ETH'};
  await open({success: true}, 'SellCrypto');
  mockState.transferData = {...mockState.transferData, orderFunds};
  await change({});
  expect(document.body.textContent).toContain(problem);
  expect(confirm().disabled).toBe(true);
  mockState.transferData = {...mockState.transferData, amount: '1.9'};
  await change({});
  expect(document.body.textContent).not.toContain(problem);
  expect(confirm().disabled).toBe(false);
});

it('says when a swap has no minimum, and only for a swap', async () => {
  const note = 'The provider sets no minimum for this swap.';
  await open({success: true}, 'Exchange');
  expect(document.body.textContent).not.toContain(note);
  const {transferData} = mockState;
  await change({transferData: {...transferData, hasNoSwapMinimum: true}});
  expect(document.body.textContent).toContain(note);
  await change({fromScreen: 'SendFunds'});
  expect(document.body.textContent).not.toContain(note);
});

it('offers no payment below the smallest one, also when the fee took the rest', async () => {
  const problem = 'The smallest payment this wallet sends is 0.00000546 BTC.';
  await open({success: true});
  const bitcoin = {
    ...mockState.transferData,
    currentCoin: {
      ...mockState.transferData.currentCoin,
      chain_name: 'bitcoin',
      symbol: 'BTC',
      decimal: 8,
    },
  };
  for (const amount of ['0', '0.000001']) {
    await change({transferData: {...bitcoin, amount}});
    expect(document.body.textContent).toContain(problem);
    expect(confirm().disabled).toBe(true);
  }
  await change({transferData: {...bitcoin, amount: '0.0001'}});
  expect(document.body.textContent).not.toContain(problem);
  expect(confirm().disabled).toBe(false);
});

// Back, another amount, then Forward: the page would show the new amount and
// pay it to the address of the old order.
it('offers no payment for an order whose form was changed behind it', async () => {
  const problem = 'The swap was changed after this order was made.';
  const exchange = {
    selectedFromAsset: {_id: 'btc', address: 'bc1qme'},
    amountFrom: '0.01',
  };
  await open({success: true, exchange}, 'Exchange');
  const transferData = {
    ...mockState.transferData,
    orderForm: getOrderForm(exchange),
  };
  await change({transferData});
  expect(document.body.textContent).not.toContain(problem);
  expect(confirm().disabled).toBe(false);
  await change({exchange: {...exchange, amountFrom: '0.5'}});
  expect(document.body.textContent).toContain(problem);
  expect(confirm().disabled).toBe(true);
  await change({exchange});
  expect(confirm().disabled).toBe(false);
  // Another payment, opened while the approval of the swap was on its way.
  await change({transferData: {...transferData, orderForm: undefined}});
  expect(document.body.textContent).toContain(problem);
  expect(confirm().disabled).toBe(true);
  await change({exchange: null});
});
