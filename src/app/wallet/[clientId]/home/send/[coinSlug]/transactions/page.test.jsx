/**
 * @jest-environment jsdom
 *
 * "Hide transactions under 1 dollar" is on from the start. It must not empty
 * the history of a coin without a known price, nor hide a payment that still
 * waits: Speed up and Cancel are reached through this list only.
 *
 *   npx jest "src/app/wallet/\[clientId\]/home/send/\[coinSlug\]/transactions/page"
 */
import React from 'react';
import {act, render, screen} from '@testing-library/react';
import TransactionsList from './page';

let mockState;

jest.mock('react-redux', () => ({
  useSelector: selector => selector(mockState),
  useDispatch: () => action => action,
}));
jest.mock('next/navigation', () => ({useRouter: () => ({push: jest.fn()})}));
jest.mock('src/hooks/useAppRoutes', () => ({
  useAppRoutes: () => ({coin: {transactionDetails: () => ''}}),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    selectCurrentCoin: state => state.coin,
    selectTransactionsByType: () => state => state.coin.transactions,
  }),
);
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => ({
  refreshCurrentCoin: () => ({unwrap: async () => ({})}),
  sendPendingTransactions: jest.fn(),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSelector',
  () => ({getPendingTransferData: () => mockState.pending}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice',
  () => ({calculateEstimateFeeForPendingTransaction: jest.fn()}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/settings/settingsSelectors',
  () => ({
    getLocalCurrency: () => 'USD',
    getHideSmallTransactions: state => state.hide,
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/settings/settingsSlice',
  () => ({
    setHideSmallTransactions: jest.fn(),
  }),
);
let mockApply;
jest.mock('components/ModalSortTransactions', () => ({onPressAppy}) => {
  mockApply = onPressAppy;
  return null;
});
jest.mock('components/ModalCancelPendingTransaction', () => () => null);
jest.mock('components/PageTitle', () => () => null);

const row = (amount, extra) => ({
  amount,
  link: amount,
  date: 1700000000000,
  status: 'SUCCESS',
  totalCourse: '0.00',
  transactionType: 'regular',
  from: 'me',
  to: 'a',
  ...extra,
});
const open = async (coin, hide = true) => {
  mockState = {
    hide,
    pending: {},
    coin: {
      chain_name: 'ethereum',
      type: 'coin',
      symbol: 'ETH',
      name: 'Ethereum',
      address: 'me',
      ...coin,
    },
  };
  await act(async () => {
    render(<TransactionsList />);
  });
  return ['7', '0.1', '0.2', '0.3'].filter(
    amount => screen.queryAllByText(`${amount} ETH`).length,
  );
};

const transactions = [
  row('7'),
  row('0.1'),
  row('0.2', {status: 'PENDING'}),
  row('0.3', {status: 'QUEUE'}),
];

it('hides small payments, but none that still waits', async () => {
  await expect(open({currencyRate: 2, transactions})).resolves.toEqual([
    '7',
    '0.2',
    '0.3',
  ]);
  expect(screen.getByText('Speed Up')).toBeTruthy();
});

it.each([undefined, 0, '0'])(
  'hides nothing while the price is not known (%s)',
  async currencyRate => {
    await expect(open({currencyRate, transactions})).resolves.toHaveLength(4);
  },
);

it('hides nothing when the setting is off', async () => {
  await expect(
    open({currencyRate: 2, transactions}, false),
  ).resolves.toHaveLength(4);
});

// The history of a Bitcoin coin holds all of its addresses, not only the one
// that is shown.
it('sorts Bitcoin payments of every own address into Received and Send', async () => {
  const bitcoin = extra => row('7', {transactionType: undefined, ...extra});
  await open({
    chain_name: 'bitcoin',
    symbol: 'BTC',
    address: 'shown',
    deriveAddresses: [{address: 'shown'}, {address: 'other'}],
    transactions: [
      bitcoin({amount: '1', from: 'payer', to: 'shown'}),
      bitcoin({amount: '2', from: 'payer', to: 'other'}),
      bitcoin({amount: '3', from: 'other', to: 'shop'}),
    ],
  });
  const amountsOf = async filter => {
    await act(async () => mockApply('Amount Ascending', filter, false));
    return screen.queryAllByText(/ BTC$/).map(node => node.textContent);
  };
  expect(await amountsOf('Received')).toEqual(['1 BTC', '2 BTC']);
  expect(await amountsOf('Send')).toEqual(['3 BTC']);
});

// The library of the web wallet names the direction with a word; the service
// turns it into the number the phone uses.
it('says which Lightning payment was received', async () => {
  const lightning = extra =>
    row('7', {transactionType: undefined, from: null, to: null, ...extra});
  await open({
    chain_name: 'bitcoin_lightning',
    transactions: [lightning({paymentType: 1}), lightning({paymentType: 0})],
  });
  expect(screen.getAllByText('Received')).toHaveLength(1);
  expect(screen.getAllByText('Sent')).toHaveLength(1);
});
