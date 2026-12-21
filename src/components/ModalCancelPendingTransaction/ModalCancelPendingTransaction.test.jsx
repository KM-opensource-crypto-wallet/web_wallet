/** @jest-environment jsdom */
/**
 * The Speed up / Cancel dialog: Yes waits for the quote whose gas limit and
 * fee caps get signed.
 *
 *   npx jest src/components/ModalCancelPendingTransaction
 */
import React from 'react';
import {render, screen} from '@testing-library/react';
import ModalCancelPendingTransaction from '.';

jest.mock('components/Loading', () => () => null);
jest.mock('components/Spinner', () => () => null);

const QUOTED = {gasLimit: '21000', maxFeePerGas: '5'};
const coin = {chain_name: 'ethereum', chain_symbol: 'ETH'};
// A payment the app signed itself: no receiver check is asked.
const transaction = {extraPendingTransactionData: {isLocallyVerified: true}};

const yesDisabled = pendingTransferData => {
  render(
    <ModalCancelPendingTransaction
      visible
      onPressYes={jest.fn()}
      onPressNo={jest.fn()}
      pendingTransferData={pendingTransferData}
      currentCoin={coin}
      localCurrency='USD'
      isCancelTransaction
      transaction={transaction}
    />,
  );
  return screen.getByRole('button', {name: 'Yes'}).disabled;
};

describe('ModalCancelPendingTransaction Yes', () => {
  it.each([
    ['while the quote is on its way', {isLoading: true, quoted: null}],
    [
      'when the quote failed',
      {isLoading: false, success: false, error: 'nodes down', quoted: null},
    ],
    [
      'when a quote came without its caps',
      {isLoading: false, success: true, transactionFee: '0.001', quoted: null},
    ],
  ])('stays disabled %s', (_, data) => {
    expect(yesDisabled(data)).toBe(true);
  });

  it('is enabled once the quote and its caps are in', () => {
    expect(
      yesDisabled({
        isLoading: false,
        success: true,
        transactionFee: '0.001',
        fiatEstimateFee: '3.00',
        quoted: QUOTED,
      }),
    ).toBe(false);
  });
});
