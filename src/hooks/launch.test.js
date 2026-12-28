/**
 * @jest-environment jsdom
 *
 * The calls of a page load are asked again when the internet is back, and a
 * disabled wallet is closed also while it is open. Real reducers and the real
 * retry module; only the server and the browser events are played.
 *
 *   npx jest src/hooks/launch.test.js
 */
import React from 'react';
import {act, cleanup, fireEvent, renderHook} from '@testing-library/react';
import {Provider} from 'react-redux';
import {combineReducers, configureStore} from '@reduxjs/toolkit';
import {cryptoProviderSlice} from 'dok-wallet-blockchain-networks/redux/cryptoProviders/cryptoProviderSlice';
import {currencySlice} from 'dok-wallet-blockchain-networks/redux/currency/currencySlice';
import {
  currentTransferSlice,
  setCurrentTransferSubmitting,
} from 'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice';
import * as api from 'dok-wallet-blockchain-networks/service/dokApi';
import {useIsDisabled} from './useIsDisabled';
import {useLaunchTasks} from './useLaunchTasks';

jest.mock('dok-wallet-blockchain-networks/service/wallet.service', () => ({}));
jest.mock('dok-wallet-blockchain-networks/cryptoChain', () => ({}));
jest.mock('dok-wallet-blockchain-networks/service/dokApi', () => ({
  getiOSBuyCryptoCountries: jest.fn(),
  getNewsAPI: jest.fn(),
  fetchCurrenciesAPI: jest.fn(),
  fetchRpcUrls: jest.fn(),
}));

const MINUTE = 60 * 1000;
const LAUNCH_CALLS = [
  'getiOSBuyCryptoCountries',
  'fetchRpcUrls',
  'getNewsAPI',
  'fetchCurrenciesAPI',
];
const calls = () => LAUNCH_CALLS.map(name => api[name].mock.calls.length);

let isReachable;
let settings;
let store;
let hook;
const respond = async value => {
  if (!isReachable) {
    // Without a stack: looking up its lines takes most of the time here.
    throw Object.assign(new Error('Network Error'), {stack: ''});
  }
  return {data: value};
};
const pass = ms => act(() => jest.advanceTimersByTimeAsync(ms));
const network = async isOnline => {
  isReachable = isOnline;
  jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(isOnline);
  await act(async () =>
    fireEvent(window, new Event(isOnline ? 'online' : 'offline')),
  );
  await pass(0);
};
const showTab = async state => {
  jest.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  await act(async () => fireEvent(document, new Event('visibilitychange')));
  await pass(0);
};
const load = async ({isReady = true} = {}) => {
  store = configureStore({
    reducer: combineReducers({
      cryptoProvider: cryptoProviderSlice.reducer,
      currency: currencySlice.reducer,
      currentTransfer: currentTransferSlice.reducer,
      wallets: (state = {allWallets: []}) => state,
    }),
    middleware: getDefault =>
      getDefault({serializableCheck: false, immutableCheck: false}),
  });
  hook = renderHook(
    ready => {
      useLaunchTasks(ready);
      return useIsDisabled();
    },
    {
      initialProps: isReady,
      wrapper: ({children}) => <Provider store={store}>{children}</Provider>,
    },
  );
  await pass(0);
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(Math, 'random').mockReturnValue(1);
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  isReachable = true;
  settings = {disableMessage: ''};
  api.getiOSBuyCryptoCountries.mockImplementation(() => respond(settings));
  api.getNewsAPI.mockImplementation(key =>
    respond([{key, message: 'Good news'}]),
  );
  api.fetchCurrenciesAPI.mockImplementation(() => respond({data: []}));
  api.fetchRpcUrls.mockImplementation(() => respond({url: {}, free_url: {}}));
});
afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
  LAUNCH_CALLS.forEach(name => api[name].mockReset());
  jest.useRealTimers();
});

it('asks once, when the store is ready', async () => {
  await load({isReady: false});
  expect(calls()).toEqual([0, 0, 0, 0]);
  hook.rerender(true);
  await pass(0);
  expect(calls()).toEqual([1, 1, 1, 1]);
  expect(store.getState().currency.newsMessage).toBe('Good news');
  // The server never takes the web wallet for an old app.
  expect(api.getiOSBuyCryptoCountries.mock.calls[0][0]).toMatchObject({
    fromDevice: 'web',
  });
});

it('loaded without internet: everything as soon as it is back', async () => {
  await network(false);
  await load();
  await pass(60 * MINUTE);
  expect(calls()).toEqual([0, 0, 0, 0]);
  settings = {disableMessage: 'This wallet is closed.'};
  await network(true);
  expect(calls()).toEqual([1, 1, 1, 1]);
  expect(hook.result.current).toBe(true);
});

it('the server is down: asked again until it answers', async () => {
  isReachable = false;
  await load();
  await pass(31 * 1000);
  expect(api.getNewsAPI).toHaveBeenCalledTimes(5);
  isReachable = true;
  await pass(5 * MINUTE);
  expect(store.getState().currency.newsMessage).toBe('Good news');
});

it('a hidden tab waits, and asks for what is old when it is shown', async () => {
  await load();
  await showTab('hidden');
  await pass(60 * MINUTE);
  expect(calls()).toEqual([1, 1, 1, 1]);
  await showTab('visible');
  expect(calls()).toEqual([2, 2, 1, 1]);
});

it('an open tab hears that the wallet is disabled, and of the end of it', async () => {
  await load();
  settings = {disableMessage: 'This wallet is closed.'};
  await pass(10 * MINUTE);
  expect(hook.result.current).toBe(true);
  settings = {disableMessage: ''};
  await pass(10 * MINUTE);
  expect(hook.result.current).toBe(false);
});

it('waits for a payment on its way, at most 3 minutes', async () => {
  await load();
  settings = {disableMessage: 'This wallet is closed.'};
  await pass(9 * MINUTE);
  await act(async () => store.dispatch(setCurrentTransferSubmitting(true)));
  await pass(2 * MINUTE);
  expect(hook.result.current).toBe(false);
  await act(async () => store.dispatch(setCurrentTransferSubmitting(false)));
  expect(hook.result.current).toBe(true);

  await act(async () => store.dispatch(setCurrentTransferSubmitting(true)));
  expect(hook.result.current).toBe(false);
  await pass(3 * MINUTE);
  expect(hook.result.current).toBe(true);
});
