/**
 * @jest-environment jsdom
 *
 * Coming back from the confirm page keeps the chosen votes, and Next waits
 * for a change of the votes that are on the network.
 *
 *   npx jest vote-staking/page.test.jsx
 */
import React from 'react';
import {act, cleanup, fireEvent, render, screen} from '@testing-library/react';
import {configureStore} from '@reduxjs/toolkit';
import {Provider} from 'react-redux';
import {customRpcSlice} from 'dok-wallet-blockchain-networks/redux/customRpc/customRpcSlice';
import {
  setSelectedVotes,
  stakingSlice,
} from 'dok-wallet-blockchain-networks/redux/staking/stakingSlice';
import {showToast} from 'utils/toast';
import VoteStaking from './page';

const NETWORK_VOTES = {T1: 3};
const mockValidators = Array.from({length: 25}, (_, index) => ({
  validatorAddress: `T${index + 1}`,
  name: `Validator ${index + 1}`,
}));
const mockCoin = {
  _id: 'trx',
  chain_name: 'tron',
  address: 'Towner',
  stakingBalance: '10.5',
};
const mockGetValidators = jest.fn();
jest.mock('utils/toast', () => ({showToast: jest.fn()}));
jest.mock('dok-wallet-blockchain-networks/cryptoChain', () => ({
  getChain: () => ({
    getStakingValidators: (...args) => mockGetValidators(...args),
  }),
  getCoin: jest.fn(),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    selectCurrentCoin: () => mockCoin,
    selectCurrentWallet: () => ({clientId: 'w'}),
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice',
  () => ({
    calculateEstimateFee: () => ({type: 'fee'}),
    updateCurrentTransferData: payload => ({type: 'transfer', payload}),
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/exchange/exchangeSlice',
  () => ({setExchangeSuccess: () => ({type: 'exchange'})}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/extraData/extraDataSlice',
  () => ({setRouteStateData: () => ({type: 'route'})}),
);
jest.mock('next/navigation', () => ({useRouter: () => ({push: jest.fn()})}));
jest.mock('src/hooks/useAppRoutes', () => ({
  useAppRoutes: () => ({coin: {confirmStaking: () => '/confirm'}}),
}));
jest.mock('theme/ThemeContext', () => ({
  ThemeContext: jest.requireActual('react').createContext({}),
}));
jest.mock('components/PageTitle', () => () => null);
jest.mock(
  'components/Loading',
  () =>
    function Loading() {
      return <span>loading</span>;
    },
);
jest.mock(
  'components/ValidatorItem',
  () =>
    function ValidatorItem({item, selectedVotes, onPressAdd}) {
      return (
        <button onClick={() => onPressAdd(item.validatorAddress)}>
          {`${item.name}: ${selectedVotes?.[item.validatorAddress] ?? 0}`}
        </button>
      );
    },
);

const open = async (votes, {answer, votedWith = mockCoin} = {}) => {
  mockGetValidators.mockReturnValue(
    answer ??
      Promise.resolve({
        validators: mockValidators,
        selectedVotes: NETWORK_VOTES,
      }),
  );
  const store = configureStore({
    reducer: {
      customRpc: customRpcSlice.reducer,
      staking: stakingSlice.reducer,
      currentTransfer: (state = {transferData: {currentCoin: votedWith}}) =>
        state,
    },
  });
  store.dispatch(setSelectedVotes(votes));
  await act(async () =>
    render(
      <Provider store={store}>
        <VoteStaking />
      </Provider>,
    ),
  );
  return store;
};
const next = () => screen.getByText('Next').closest('button');
beforeEach(() => showToast.mockClear());

it('shows the votes of the network first, without a next step', async () => {
  await open(null);
  expect(screen.getByText('Validator 1: 3')).toBeTruthy();
  expect(next().disabled).toBe(true);
  await act(async () => fireEvent.click(screen.getByText('Validator 2: 0')));
  expect(screen.getByText('Validator 2: 5')).toBeTruthy();
  expect(next().disabled).toBe(false);
});

it('keeps the chosen votes of a user who comes back', async () => {
  const store = await open({T1: 3, T2: 5});
  expect(screen.getByText('Validator 2: 5')).toBeTruthy();
  expect(next().disabled).toBe(false);
  expect(store.getState().staking.selectedVotes).toEqual({T1: 3, T2: 5});
});

it('shows no loader under the results of a search', async () => {
  await open(null);
  expect(screen.queryByText('loading')).toBeTruthy();
  await act(async () =>
    fireEvent.change(screen.getByPlaceholderText('Search'), {
      target: {value: 'Validator 25'},
    }),
  );
  expect(screen.getByText('Validator 25: 0')).toBeTruthy();
  expect(screen.queryByText('loading')).toBeNull();
});

it('does not give the row of one validator to another during a search', async () => {
  await open(null);
  const row = screen.getByText('Validator 2: 0');
  await act(async () =>
    fireEvent.change(screen.getByPlaceholderText('Search'), {
      target: {value: 'Validator 2'},
    }),
  );
  expect(screen.queryByText('Validator 1: 3')).toBeNull();
  expect(screen.getByText('Validator 2: 0')).toBe(row);
});

it('drops a vote whose validator is not listed now, and says so', async () => {
  const store = await open(
    {T1: 3, T2: 5},
    {
      answer: Promise.resolve({
        validators: mockValidators.slice(0, 1),
        selectedVotes: NETWORK_VOTES,
      }),
    },
  );
  expect(store.getState().staking.selectedVotes).toEqual({T1: 3});
  expect(next().disabled).toBe(true);
  expect(showToast.mock.lastCall[0].title).toBe('Some votes were removed');
});

it('has no next step without validators', async () => {
  await open({T1: 3, T2: 5}, {answer: Promise.resolve({validators: []})});
  expect(next().disabled).toBe(true);
  expect(showToast).toHaveBeenCalledTimes(1);
  expect(showToast.mock.lastCall[0].title).not.toMatch(/votes/);
});

it('does not take over the votes of another address', async () => {
  const store = await open(
    {T2: 5},
    {votedWith: {chain_name: 'tron', address: 'Tother'}},
  );
  expect(store.getState().staking.selectedVotes).toEqual(NETWORK_VOTES);
  expect(next().disabled).toBe(true);
  expect(showToast).not.toHaveBeenCalled();
});

it('ignores an answer that comes after the page was left', async () => {
  let arrive;
  const store = await open(
    {T1: 3, T2: 5},
    {answer: new Promise(resolve => (arrive = resolve))},
  );
  cleanup();
  store.dispatch(setSelectedVotes(null));
  await act(async () =>
    arrive({validators: mockValidators, selectedVotes: NETWORK_VOTES}),
  );
  expect(store.getState().staking.selectedVotes).toEqual(NETWORK_VOTES);
});
