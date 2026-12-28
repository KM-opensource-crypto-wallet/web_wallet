/**
 * @jest-environment jsdom
 *
 * The Speed up / Cancel page: each button waits for the quote whose gas limit
 * and fee caps get signed.
 *
 *   npx jest "src/app/wallet/\[clientId\]/home/send/\[coinSlug\]/transactions/update-transaction"
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import UpdateTransaction from './page';

let mockData;
jest.mock('react-redux', () => ({
  useSelector: selector => selector(),
  useDispatch: () => jest.fn(),
}));
jest.mock('next/navigation', () => ({useRouter: () => ({})}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    selectCurrentCoin: () => ({
      chain_name: 'ethereum',
      chain_symbol: 'ETH',
      symbol: 'ETH',
      name: 'Ethereum',
    }),
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSelector',
  () => ({getUpdateTransactionData: () => mockData}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice',
  () => ({
    fetchTransactionData: jest.fn(),
    resetUpdateTransactionData: jest.fn(),
  }),
);
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => ({
  sendPendingTransactions: jest.fn(),
}));
jest.mock('dok-wallet-blockchain-networks/helper', () => ({
  getCustomizePublicAddress: value => value,
  isCustomAddressNotSupportedChain: () => true,
}));
jest.mock('assets/images/icons', () => ({__esModule: true, default: {}}));
jest.mock('components/PageTitle', () => () => null);
jest.mock('components/Loading', () => () => null);
jest.mock('components/ModalConfirmTransaction', () => () => null);

const QUOTED = {gasLimit: '21000', maxFeePerGas: '5'};
const fetched = change => ({
  isLoading: false,
  success: true,
  // A payment the app signed itself: no receiver check is asked.
  transactionData: {
    amount: '1',
    from: '0x2222',
    to: '0x1111',
    extraPendingTransactionData: {isLocallyVerified: true},
  },
  cancelFee: '0.001',
  speedUpFee: '0.002',
  cancelQuoted: QUOTED,
  speedUpQuoted: QUOTED,
  ...change,
});

const disabled = change => {
  mockData = fetched(change);
  render(<UpdateTransaction />);
  return {
    cancel: screen.getByRole('button', {name: 'Cancel transaction'}).disabled,
    speedUp: screen.getByRole('button', {name: 'Speed up transaction'})
      .disabled,
  };
};

describe('UpdateTransaction buttons', () => {
  it('are enabled once both quotes and their caps are in', () => {
    expect(disabled()).toEqual({cancel: false, speedUp: false});
  });

  it('keep Cancel disabled without the caps of its quote', () => {
    expect(disabled({cancelQuoted: null}).cancel).toBe(true);
  });

  it('keep Speed up disabled without the caps of its quote', () => {
    expect(disabled({speedUpQuoted: null}).speedUp).toBe(true);
  });

  it('are not offered when the quote failed', () => {
    mockData = fetched({
      success: false,
      error: 'nodes down',
      cancelFee: null,
      speedUpFee: null,
      cancelQuoted: null,
      speedUpQuoted: null,
    });
    render(<UpdateTransaction />);
    expect(screen.queryByRole('button', {name: 'Cancel transaction'})).toBe(
      null,
    );
    expect(
      screen.queryByRole('button', {name: 'Speed up transaction'}),
    ).toBeNull();
  });
});

it('says what is wrong with a hash typed by hand', async () => {
  mockData = {};
  render(<UpdateTransaction />);
  const field = screen.getByRole('textbox');
  await act(async () => fireEvent.change(field, {target: {value: '0x123'}}));
  await act(async () => fireEvent.blur(field));
  expect(screen.getByText(/^This is not a transaction hash/)).toBeTruthy();
});
