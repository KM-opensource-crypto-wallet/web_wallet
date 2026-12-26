/**
 * @jest-environment jsdom
 *
 * The approval windows of a swap: whose coin pays the fee, and which fee is
 * shown once the user takes over the price.
 *
 *   npx jest src/components/ModalAllowanceInfo
 */
import React from 'react';
import {act, cleanup, fireEvent, render, screen} from '@testing-library/react';
import ModalAllowanceInfo from 'components/ModalAllowanceInfo';
import ModalPermitInfo from 'components/ModalPermitInfo';

let mockState;
const mockDispatched = [];
let mockAnswer = async () => ({});
const mockEstimates = [];
const mockThunk = () => {
  mockEstimates.push(1);
  return {unwrap: () => mockAnswer()};
};
const mockDispatch = action => {
  mockDispatched.push(action);
  return action;
};
jest.mock('react-redux', () => ({
  useSelector: selector => selector(mockState),
  useDispatch: () => mockDispatch,
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/exchange/exchangeSlice',
  () => ({
    fetchExchangeApproveEstimationFee: () => mockThunk(),
    fetchExchangePermitApproveEstimationFee: () => mockThunk(),
    updateExchangeApproveFees: payload => ({fees: payload}),
  }),
);
jest.mock('dok-wallet-blockchain-networks/redux/staking/stakingSlice', () => ({
  fetchStakingApproveEstimationFee: () => mockThunk(),
  updateApproveFees: payload => ({fees: payload}),
}));

jest.mock('components/ModalConfirmTransaction', () => () => null);

// The open wallet has no ETH; the wallet that pays the swap has.
const eth = totalAmount => ({
  _id: 'eth',
  symbol: 'ETH',
  chain_name: 'ethereum',
  type: 'coin',
  isInWallet: true,
  totalAmount,
});
const APPROVAL = {
  spender: '0xspender',
  nonce: 1,
  transactionFee: '0.01',
  feesOptions: [
    {title: 'Recommended', gasPrice: '10'},
    {title: 'Fast', gasPrice: '20'},
  ],
};
const stateWith = ({open = '0', paying = '1'} = {}) => ({
  wallets: {
    currentWalletClientId: 'open',
    allWallets: [
      {clientId: 'open', walletName: 'Open', coins: [eth(open)]},
      {clientId: 'paying', walletName: 'Paying', coins: [eth(paying)]},
    ],
  },
  exchange: {allowanceData: APPROVAL, permitAllowanceData: APPROVAL},
  staking: {allowanceData: APPROVAL},
});

const show = async (Window, props) => {
  cleanup();
  let window;
  await act(async () => {
    window = render(<Window visible {...props} />);
  });
  return window;
};
const isApproveOff = () =>
  screen
    .getAllByRole('button')
    .filter(button => /^approve/i.test(button.textContent))
    .pop().disabled;
const texts = () => document.body.textContent;
const LABELS = {fast: /^Fast/, custom: /^Custom/};
const choose = async type => {
  if (!screen.queryByText(LABELS.custom)) {
    fireEvent.click(screen.getByText('Advanced options'));
  }
  await act(async () => fireEvent.click(screen.getByText(LABELS[type])));
};

const PROPS = {
  source: 'exchange',
  tokenSymbol: 'USDT',
  requiredAmount: '5',
  availableAmount: '9',
  chainName: 'ethereum',
  chainSymbol: 'ETH',
};
const NO_FEE_MONEY = 'Insufficient ETH balance to pay the network fee.';

beforeEach(() => {
  mockDispatched.length = 0;
  mockEstimates.length = 0;
  mockAnswer = async () => ({});
  mockState = stateWith();
});

describe.each([
  ['the approval', ModalAllowanceInfo, {}],
  ['the Permit2 approval', ModalPermitInfo, {target: 'permit'}],
])('%s', (_, Window, target) => {
  it('counts the coin of the wallet that pays, not of the open one', async () => {
    await show(Window, {...PROPS, walletClientId: 'paying'});
    expect(texts()).not.toContain(NO_FEE_MONEY);
    mockState = stateWith({open: '1', paying: '0'});
    await show(Window, {...PROPS, walletClientId: 'paying'});
    expect(texts()).toContain(NO_FEE_MONEY);
  });

  it('counts the open wallet when no other pays, also with nothing in it', async () => {
    await show(Window, PROPS);
    expect(texts()).toContain(NO_FEE_MONEY);
    mockState = stateWith({open: '1', paying: '0'});
    await show(Window, PROPS);
    expect(texts()).not.toContain(NO_FEE_MONEY);
  });

  // The slice drops the answer to a request of an earlier opening.
  it('asks for itself when it is opened again while a request runs', async () => {
    mockState = stateWith({open: '1'});
    mockAnswer = () => new Promise(() => {});
    const window = await show(Window, PROPS);
    expect(mockEstimates).toHaveLength(1);
    await act(async () => window.rerender(<Window {...PROPS} />));
    await act(async () => window.rerender(<Window visible {...PROPS} />));
    expect(mockEstimates).toHaveLength(2);
  });

  it('cannot be approved before its fee is known', async () => {
    mockState = stateWith({open: '1'});
    await show(Window, {...PROPS, onContinue: jest.fn()});
    expect(isApproveOff()).toBe(false);
    const {transactionFee, ...noFee} = APPROVAL;
    mockState.exchange = {allowanceData: noFee, permitAllowanceData: noFee};
    await show(Window, {...PROPS, onContinue: jest.fn()});
    expect(isApproveOff()).toBe(true);
  });

  it('shows the fee of the price in the field when Custom is chosen', async () => {
    mockState = stateWith({open: '1'});
    await show(Window, PROPS);
    await choose('fast', '20');
    mockDispatched.length = 0;
    await choose('custom');
    expect(mockDispatched).toEqual([
      {fees: {...target, gasPrice: '20', convertedChainName: 'ethereum'}},
    ]);
  });
});
