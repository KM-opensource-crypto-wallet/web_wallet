/**
 * @jest-environment jsdom
 *
 * "Change to Default RPC" removes the server that failed, for the wallets
 * that use it: another wallet can have a working one for the same network.
 *
 *   npx jest src/utils/toast.test.jsx
 */
import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import {configureStore} from '@reduxjs/toolkit';
import {Provider} from 'react-redux';
import {toast} from 'react-toastify';
import {customRpcSlice} from 'dok-wallet-blockchain-networks/redux/customRpc/customRpcSlice';
import {closeWalletToasts, showToast} from 'utils/toast';

jest.mock('react-toastify', () => ({
  toast: {
    dismiss: jest.fn(),
    error: jest.fn(),
    success: jest.fn(),
    warning: jest.fn(),
  },
}));
jest.mock('services/logger', () => ({addBreadcrumb: jest.fn()}));
const mockWallets = [{clientId: 'w1'}, {clientId: 'w2'}];
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({selectVisibleWallets: () => mockWallets}),
);

const entry = (walletClientId, customRpcUrl) => ({
  chain_name: 'ethereum',
  customRpcUrl,
  walletClientId,
});

it('leaves the working server of another wallet alone', () => {
  const store = configureStore({
    reducer: {customRpc: customRpcSlice.reducer},
    preloadedState: {
      customRpc: {
        customRpcList: {
          ethereum_w1: entry('w1', 'https://works.example'),
          ethereum_w2: entry('w2', 'https://broken.example'),
        },
      },
    },
  });
  showToast({
    type: 'rpcError',
    props: {chain_name: 'ethereum', customRpcUrl: 'https://broken.example'},
  });
  render(<Provider store={store}>{toast.error.mock.lastCall[0]}</Provider>);
  fireEvent.click(screen.getByText('Change to Default RPC'));
  expect(Object.keys(store.getState().customRpc.customRpcList)).toEqual([
    'ethereum_w1',
  ]);
});

it.each([
  ['errorToast', 'error'],
  ['warningToast', 'warning'],
  ['successToast', 'success'],
])('%s stays open only when asked to', (type, name) => {
  showToast({type, title: 'a', autoHide: false});
  expect(toast[name].mock.lastCall[1]).toEqual({autoClose: false});
  showToast({type, title: 'a'});
  expect(toast[name].mock.lastCall[1]).toBeUndefined();
});

it('closes the message of a wallet that is not open any more', () => {
  toast.dismiss.mockClear();
  toast.warning.mockReturnValueOnce('other').mockReturnValueOnce('of b');
  showToast({type: 'warningToast', title: 'Other'});
  showToast({
    type: 'warningToast',
    title: 'Addresses to add again',
    autoHide: false,
    props: {walletClientId: 'b'},
  });
  closeWalletToasts({except: ['a', 'b']});
  expect(toast.dismiss).not.toHaveBeenCalled();
  closeWalletToasts({except: ['a']});
  closeWalletToasts({except: ['a']});
  expect(toast.dismiss.mock.calls).toEqual([['of b']]);
});

it('tells only a close by the user', () => {
  const onDismiss = jest.fn();
  const show = id => {
    toast.warning.mockReturnValueOnce(id);
    showToast({
      type: 'warningToast',
      title: 'Addresses to add again',
      autoHide: false,
      props: {walletClientId: 'b'},
      onDismiss,
    });
    return toast.warning.mock.lastCall[1].onClose;
  };
  // The library calls `onClose` for every close.
  const closedWithWallet = show('first');
  closeWalletToasts({except: ['a']});
  closedWithWallet();
  expect(onDismiss).not.toHaveBeenCalled();
  show('second')();
  expect(onDismiss).toHaveBeenCalledTimes(1);
});
