/**
 * @jest-environment jsdom
 *
 * "Turn off now" costs a network fee. The user is told what is known about the
 * removal, so nobody pays twice and nobody thinks that the account is safe
 * while it is not.
 *
 *   npx jest src/components/ModalBatchDelegation
 */
import React from 'react';
import {act, fireEvent, render} from '@testing-library/react';
import {Provider} from 'react-redux';
import {configureStore} from '@reduxjs/toolkit';
import {getCoin} from 'dok-wallet-blockchain-networks/cryptoChain';
import {markMaybeSent} from 'dok-wallet-blockchain-networks/helper/sendErrors';
import {walletsSlice} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';
import {showToast} from 'src/utils/toast';
import ModalBatchDelegation from '.';

jest.mock('dok-wallet-blockchain-networks/cryptoChain', () => ({
  getCoin: jest.fn(),
}));
// Needs TextEncoder at load, which jsdom lacks; nothing here is Bitcoin.
jest.mock(
  'dok-wallet-blockchain-networks/service/bitcoinHdAddress',
  () => ({}),
);
jest.mock('dok-wallet-blockchain-networks/service/dokApi', () => ({}));
jest.mock('dok-wallet-blockchain-networks/service/walletconnect', () => ({}));
jest.mock('myWallet/wallet.service', () => ({}));
jest.mock('src/utils/toast', () => ({showToast: jest.fn()}));

const ADDRESS = '0x2222222222222222222222222222222222222222';
const HASH = `0x${'cd'.repeat(32)}`;
const eth = {
  _id: 'eth',
  chain_name: 'ethereum',
  type: 'coin',
  symbol: 'ETH',
  address: ADDRESS,
};
const notice = {coinId: 'eth', chain_symbol: 'ETH', address: ADDRESS};

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

// Presses "Turn off now"; `network` is what the nodes answer.
const turnOff = async network => {
  getCoin.mockResolvedValue({
    revokeDelegation: async () => HASH,
    ...network,
  });
  showToast.mockClear();
  const onClose = jest.fn();
  const store = configureStore({
    reducer: (state = {}) => state,
    preloadedState: {
      wallets: {
        ...walletsSlice.reducer(undefined, {type: '@@init'}),
        allWallets: [{clientId: 'w1', phrase: 'x', coins: [eth]}],
        currentWalletClientId: 'w1',
      },
      settings: {localCurrency: 'USD'},
      customRpc: {},
    },
  });
  const page = render(
    <Provider store={store}>
      <ModalBatchDelegation notice={notice} onClose={onClose} />
    </Provider>,
  );
  await act(async () => fireEvent.click(page.getByText('Turn off now')));
  page.unmount();
  return {
    toasts: showToast.mock.calls.map(([toast]) => toast),
    isClosed: onClose.mock.calls.length === 1,
  };
};

it('says only what is known about the removal', async () => {
  const lostAnswer = await turnOff({
    revokeDelegation: async () => {
      throw markMaybeSent(new Error('request timeout'), HASH);
    },
  });
  expect(lostAnswer).toEqual({
    toasts: [
      {
        type: 'warningToast',
        title: 'Removal not confirmed',
        message: expect.stringContaining(
          'check your history before you try again',
        ),
      },
    ],
    isClosed: true,
  });

  const waiting = await turnOff({waitForConfirmation: async () => 'pending'});
  expect(waiting).toEqual({
    toasts: [
      {
        type: 'successToast',
        title: 'Removal submitted',
        message: 'It should finish within a minute.',
      },
    ],
    isClosed: true,
  });

  const done = await turnOff({
    waitForConfirmation: async () => ({status: 'success'}),
  });
  expect(done.toasts).toEqual([
    {type: 'successToast', title: 'Batch Sending Switched Off'},
  ]);

  const refused = await turnOff({
    revokeDelegation: async () => {
      throw new Error('insufficient funds for gas');
    },
  });
  expect(refused).toEqual({
    toasts: [
      {
        type: 'errorToast',
        title: 'Failed to Switch Off Batch Sending',
        message: 'insufficient funds for gas',
      },
    ],
    isClosed: false,
  });
});
