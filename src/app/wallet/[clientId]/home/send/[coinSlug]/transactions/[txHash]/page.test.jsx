/**
 * @jest-environment jsdom
 *
 * The details page asks the node for a transaction every 30 s only while it
 * is not settled. A settled one from the list is not asked again, also when
 * the node has no details for it (`{data: null}`, e.g. on a token page).
 *
 *   npx jest "src/app/wallet/\[clientId\]/home/send/\[coinSlug\]/transactions"
 */
import React from 'react';
import {act, render} from '@testing-library/react';
import {fetchTransactionByHash} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';
import TransactionDetails from './page';

const TX = '0xabc';
let mockState;

jest.mock('react-redux', () => ({
  useSelector: selector => selector(mockState),
  useDispatch: () => action => action,
}));
jest.mock('next/navigation', () => ({useParams: () => ({txHash: '0xabc'})}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    selectCurrentCoin: state => state.coin,
    selectUserCoins: () => [],
    selectCurrentCoinRecentTransaction: () => null,
  }),
);
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => ({
  // The node has nothing for it: the thunk resolves with no data.
  fetchTransactionByHash: jest.fn(() => ({
    unwrap: async () => ({recentTransaction: {data: null}}),
  })),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/settings/settingsSelectors',
  () => ({getLocalCurrency: () => 'USD'}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/extraData/extraSelectors',
  () => ({getRouteStateData: () => null}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/extraData/extraDataSlice',
  () => ({setRouteStateData: jest.fn(p => ({type: 'route', p}))}),
);
jest.mock('components/PageTitle', () => () => null);
jest.mock('utils/toast', () => ({showToast: jest.fn()}));

const open = async (status, transactions, coin) => {
  mockState = {
    coin: {
      chain_name: 'ethereum',
      symbol: 'USDT',
      type: 'token',
      transactions: transactions ?? [
        {link: TX, status, amount: '1', date: Date.now()},
      ],
      ...coin,
    },
  };
  await act(async () => {
    render(<TransactionDetails />);
  });
};

beforeEach(() => {
  jest.useFakeTimers();
  fetchTransactionByHash.mockClear();
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  jest.useRealTimers();
  console.error.mockRestore();
});

it('does not ask again for a settled transaction from the list', async () => {
  await open('SUCCESS');
  await act(async () => jest.advanceTimersByTime(90000));
  expect(fetchTransactionByHash).toHaveBeenCalledTimes(1);
});

// The history of a Bitcoin coin holds all of its addresses, not only the one
// that is shown.
it('says that Bitcoin came in on another address of the coin', async () => {
  await open(
    'SUCCESS',
    [
      {
        link: TX,
        status: 'SUCCESS',
        amount: '0.5',
        date: Date.now(),
        from: 'bc1qpayer',
        to: 'bc1qother',
      },
    ],
    {
      chain_name: 'bitcoin',
      symbol: 'BTC',
      type: 'coin',
      address: 'bc1qshown',
      deriveAddresses: [{address: 'bc1qshown'}, {address: 'bc1qother'}],
    },
  );
  const page = document.body.textContent;
  expect(page).toContain('Received');
  expect(page).toContain('+0.5 BTC');
  expect(page).not.toContain('Sent');
});

// COMP for staked USDC.
it('names the coin of a reward', async () => {
  await open('SUCCESS', [
    {
      link: TX,
      status: 'SUCCESS',
      amount: '1.5',
      date: Date.now(),
      isStakingRewards: true,
      rewardSymbol: 'COMP',
    },
  ]);
  expect(document.body.textContent).toContain('1.5 COMP');
});

it.each([
  ['a payment that went back', 'RETURNED', 'Returned'],
  ['a failed payment', 'FAIL', 'Failed'],
])('shows %s, and does not ask for it again', async (_, status, label) => {
  await open(status);
  expect(document.body.textContent).toContain(label);
  await act(async () => jest.advanceTimersByTime(90000));
  expect(fetchTransactionByHash).toHaveBeenCalledTimes(1);
});

it('keeps asking for a pending one', async () => {
  await open('PENDING');
  // One tick at a time: each answer arrives before the next tick.
  await act(async () => jest.advanceTimersByTime(30000));
  await act(async () => jest.advanceTimersByTime(30000));
  expect(fetchTransactionByHash).toHaveBeenCalledTimes(3);
});

it('keeps asking when a slow first answer says pending', async () => {
  let answer;
  fetchTransactionByHash.mockImplementationOnce(() => ({
    unwrap: () => new Promise(resolve => (answer = resolve)),
  }));
  await open('SUCCESS');
  // The first answer is still on its way when the first 30 s tick comes.
  await act(async () => jest.advanceTimersByTime(30000));
  await act(async () =>
    answer({
      recentTransaction: {
        data: {
          link: TX,
          status: 'PENDING',
          amount: '1',
          from: '0x1',
          to: '0x2',
        },
      },
    }),
  );
  await act(async () => jest.advanceTimersByTime(30000));
  expect(fetchTransactionByHash).toHaveBeenCalledTimes(2);
});

it('keeps asking when the first answer takes over a minute and says pending', async () => {
  let answer;
  fetchTransactionByHash.mockImplementationOnce(() => ({
    unwrap: () => new Promise(resolve => (answer = resolve)),
  }));
  await open('SUCCESS');
  await act(async () => jest.advanceTimersByTime(30000));
  await act(async () => jest.advanceTimersByTime(35000));
  await act(async () =>
    answer({
      recentTransaction: {data: {link: TX, status: 'PENDING', amount: '1'}},
    }),
  );
  expect(fetchTransactionByHash).toHaveBeenCalledTimes(1);
  await act(async () => jest.advanceTimersByTime(30000));
  expect(fetchTransactionByHash).toHaveBeenCalledTimes(2);
});

it('asks again when an answer never comes, and ignores it if it still does', async () => {
  let late;
  fetchTransactionByHash.mockImplementationOnce(() => ({
    unwrap: () => new Promise(resolve => (late = resolve)),
  }));
  await open('PENDING');
  await act(async () => jest.advanceTimersByTime(30000));
  expect(fetchTransactionByHash).toHaveBeenCalledTimes(1);
  await act(async () => jest.advanceTimersByTime(30000));
  expect(fetchTransactionByHash).toHaveBeenCalledTimes(2);
  // The old answer says settled; the page goes by the newer one and asks on.
  await act(async () =>
    late({recentTransaction: {data: {link: TX, status: 'SUCCESS'}}}),
  );
  await act(async () => jest.advanceTimersByTime(30000));
  expect(fetchTransactionByHash).toHaveBeenCalledTimes(3);
});

describe('a call that is not a transfer of the token', () => {
  beforeEach(() => {
    fetchTransactionByHash.mockImplementation(() => ({
      unwrap: async () => ({
        recentTransaction: {
          data: {
            isStatusOnly: true,
            link: TX,
            status: 'FAILED',
            blockNumber: 100,
            blockTimestamp: '0x6553f100',
            confirmations: 3,
          },
        },
      }),
    }));
  });

  it('shows how a stake ended, and keeps its own amount', async () => {
    await open('PENDING', [
      {
        link: TX,
        status: 'PENDING',
        amount: '25.5',
        date: Date.now(),
        isCreateStaking: true,
      },
    ]);
    const page = document.body.textContent;
    expect(page).toContain('Failed');
    expect(page).not.toContain('Pending');
    expect(page).toContain('25.5');
    // Settled: not asked again.
    await act(async () => jest.advanceTimersByTime(90000));
    expect(fetchTransactionByHash).toHaveBeenCalledTimes(1);
  });

  it('shows no payment when the page has none of its own', async () => {
    await open('PENDING', []);
    expect(document.body.textContent).toContain('No transaction data found.');
  });
});
