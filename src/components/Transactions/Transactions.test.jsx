/**
 * @jest-environment jsdom
 *
 * A history that could not be read says so: it never looks like a new wallet
 * without payments.
 *
 *   npx jest src/components/Transactions
 */
import React from 'react';
import {render, screen} from '@testing-library/react';
import Transactions from '.';

jest.mock('react-redux', () => ({
  useSelector: () => ({}),
  useDispatch: () => jest.fn(),
}));
jest.mock('next/navigation', () => ({useRouter: () => ({push: jest.fn()})}));
jest.mock('src/hooks/useAppRoutes', () => ({
  useAppRoutes: () => ({coin: {transactionDetails: () => '/tx'}}),
}));
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => ({
  sendPendingTransactions: jest.fn(),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice',
  () => ({calculateEstimateFeeForPendingTransaction: jest.fn()}),
);
jest.mock('data/currency', () => ({currencySymbol: {USD: '$'}}));
jest.mock('assets/images/icons', () => ({__esModule: true, default: {}}));
jest.mock('components/Spinner', () => () => null);
jest.mock('components/ModalCancelPendingTransaction', () => () => null);

const ROW = {link: '0x1', status: 'SUCCESS', amount: '1', to: '0xme'};
const show = (transactions, isHistoryUnread, coin) =>
  render(
    <Transactions
      renderList={transactions}
      localCurrency='USD'
      currentCoin={{
        chain_name: 'ethereum',
        type: 'coin',
        symbol: 'ETH',
        address: '0xMe',
        transactions,
        isHistoryUnread,
        ...coin,
      }}
    />,
  );

it('says that an empty list could not be loaded', () => {
  show([], true);
  expect(screen.getByRole('status').textContent).toMatch(/could not be loaded/);
  expect(screen.queryByText(/Make a payment/)).toBeNull();
});

it('keeps the known payments and says that new ones may be missing', () => {
  show([ROW], true);
  expect(screen.getByRole('status').textContent).toMatch(/may be missing/);
  expect(screen.getByText('Received')).toBeTruthy();
});

// The history of a Bitcoin coin holds all of its addresses, not only the one
// that is shown.
it('shows what came in on another Bitcoin address as received', () => {
  show([{...ROW, to: 'bc1qother'}], false, {
    chain_name: 'bitcoin',
    symbol: 'BTC',
    address: 'bc1qshown',
    deriveAddresses: [{address: 'bc1qshown'}, {address: 'bc1qother'}],
  });
  expect(screen.getByText('Received')).toBeTruthy();
  expect(screen.queryByText('Sent')).toBeNull();
});

it('invites to a first payment when there really is none', () => {
  show([], false);
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.getByText(/Make a payment/)).toBeTruthy();
});
