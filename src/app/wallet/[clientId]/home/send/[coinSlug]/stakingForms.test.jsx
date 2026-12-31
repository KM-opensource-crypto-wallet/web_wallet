/**
 * @jest-environment jsdom
 *
 * The forms for a stake and for its reward open at once, and hand over a new
 * payment, without anything of the payment that was made before.
 *
 *   npx jest stakingForms
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {configureStore} from '@reduxjs/toolkit';
import {Provider} from 'react-redux';
import {
  currentTransferSlice,
  setCurrentTransferData,
} from 'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice';
import {getTransferData} from 'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSelector';
import {
  extraDataSlice,
  setRouteStateData,
} from 'dok-wallet-blockchain-networks/redux/extraData/extraDataSlice';
import {stakingSlice} from 'dok-wallet-blockchain-networks/redux/staking/stakingSlice';
import CreateStaking from './create-staking/page';
import WithdrawStaking from './withdraw-staking/page';

const mockTrx = {
  chain_name: 'tron',
  symbol: 'TRX',
  address: 'Towner',
  totalAmount: '100',
  currencyRate: '0.3',
  decimal: 6,
};
const mockUsdc = {
  chain_name: 'ethereum',
  symbol: 'USDC',
  type: 'token',
  address: '0xme',
  decimal: 6,
  currencyRate: '1',
  staking: ['Maple', 'Aave'].map(name => ({
    stakedAmount: '5',
    validatorInfo: {name},
  })),
};
let mockOpenCoin = mockTrx;
const EARLIER = {
  isSendFunds: true,
  sendsAll: true,
  isMax: true,
  toAddress: 'bc1qshop',
  memo: 'rent',
  transactionFee: '0.0001',
  selectedUTXOs: [{txid: 'a', vout: 0}],
  selectedUTXOsValue: '0.009',
};

jest.mock('dok-wallet-blockchain-networks/cryptoChain', () => ({}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice',
  () => ({
    ...jest.requireActual(
      'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice',
    ),
    calculateEstimateFee: () => ({type: 'fee'}),
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/exchange/exchangeSlice',
  () => ({setExchangeSuccess: () => ({type: 'exchange'})}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/settings/settingsSelectors',
  () => ({getLocalCurrency: () => 'USD'}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({selectCurrentCoin: () => mockOpenCoin}),
);
jest.mock('next/navigation', () => ({useRouter: () => ({push: jest.fn()})}));
jest.mock('src/hooks/useAppRoutes', () => ({
  useAppRoutes: () => ({coin: {confirmStaking: () => '/confirm'}}),
}));
jest.mock('components/PageTitle', () => () => null);
jest.mock('components/SelectInput', () => () => null);
jest.mock('components/StakingItem', () => () => null);
jest.mock('components/ModalAllowanceInfo', () => () => null);

const open = async (Form, withdrawStaking) => {
  const store = configureStore({
    reducer: {
      currentTransfer: currentTransferSlice.reducer,
      extraData: extraDataSlice.reducer,
      staking: stakingSlice.reducer,
    },
  });
  store.dispatch(setCurrentTransferData(EARLIER));
  store.dispatch(setRouteStateData({withdrawStaking}));
  await act(async () =>
    render(
      <Provider store={store}>
        <Form />
      </Provider>,
    ),
  );
  return () => getTransferData(store.getState());
};
const next = () =>
  act(async () => fireEvent.click(screen.getByText('Next').closest('button')));
const leftOf = transfer =>
  Object.keys(EARLIER).filter(key => transfer[key] === EARLIER[key]);

it('does not wait for validators on a network that has none', async () => {
  await open(CreateStaking);
  expect(screen.queryByText('Next')).not.toBeNull();
});

it('stakes nothing that belongs to the payment before', async () => {
  const getTransfer = await open(CreateStaking);
  await act(async () =>
    fireEvent.change(document.querySelector('#amount'), {
      target: {value: '50'},
    }),
  );
  await next();
  expect(getTransfer()).toMatchObject({amount: '50', currentCoin: mockTrx});
  expect(leftOf(getTransfer())).toEqual([]);
});

it('claims a reward without anything of the payment before', async () => {
  const getTransfer = await open(WithdrawStaking, {
    isStakingRewards: true,
    selectedStake: {amount: '2', fiatAmount: '0.6'},
  });
  await next();
  expect(getTransfer()).toMatchObject({amount: '2', currentCoin: mockTrx});
  expect(leftOf(getTransfer())).toEqual([]);
});

it.each([
  ['Maple', 1],
  ['Aave', 0],
])('says when %s pays out an unstaking later', async (name, count) => {
  mockOpenCoin = mockUsdc;
  await open(WithdrawStaking, {
    isDeactivateStaking: true,
    selectedStake: mockUsdc.staking.find(
      ({validatorInfo}) => validatorInfo.name === name,
    ),
  });
  mockOpenCoin = mockTrx;
  expect(screen.queryAllByText(/pays this out later/)).toHaveLength(count);
});
