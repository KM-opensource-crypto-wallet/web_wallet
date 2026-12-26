/**
 * Deleting everything after a lost password or too many wrong ones: what goes,
 * in which order, and that a Google sign-out without an answer holds nothing
 * up.
 */
import {signOut} from 'next-auth/react';
import {disconnectAllWalletConnectSessions} from 'dok-wallet-blockchain-networks/service/walletconnect';
import {wipeAllLocalData} from 'redux/storage/wipe';
import {deleteAllData} from 'security/deleteAllData';
import {withWipeLock} from 'security/wipeLock';

const mockSteps = [];
const mockStep = name => {
  mockSteps.push(name);
  return {type: name};
};
jest.mock('next-auth/react', () => ({signOut: jest.fn()}));
jest.mock('services/logger', () => ({captureError: jest.fn()}));
jest.mock('redux/store', () => ({persistor: {pause: () => mockStep('pause')}}));
jest.mock('redux/storage/wipe', () => ({wipeAllLocalData: jest.fn()}));
jest.mock('security/wipeLock', () => ({
  withWipeLock: jest.fn(wipe => wipe()),
}));
jest.mock('security/tabSync', () => ({
  TAB_MESSAGES: {WIPING: 'wiping', WIPED: 'wiped'},
  tellOtherTabs: type => mockStep(type),
}));
jest.mock('dok-wallet-blockchain-networks/service/walletconnect', () => ({
  disconnectAllWalletConnectSessions: jest.fn(),
}));
jest.mock('dok-wallet-blockchain-networks/redux/auth/authSlice', () => ({
  logOutSuccess: () => mockStep('logOut'),
}));
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => ({
  resetWallet: () => mockStep('resetWallet'),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice',
  () => ({resetCurrentTransferData: () => mockStep('resetTransfer')}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/batchTransaction/batchTransactionSlice',
  () => ({resetBatchTransactions: () => mockStep('resetBatch')}),
);

const ALL = [
  'wiping',
  'disconnect',
  'signOut',
  'pause',
  'logOut',
  'resetWallet',
  'resetTransfer',
  'resetBatch',
  'wipe',
  'wiped',
  '/auth/registration',
];

beforeEach(() => {
  jest.useFakeTimers();
  mockSteps.length = 0;
  global.window = {location: {replace: url => mockSteps.push(url)}};
  disconnectAllWalletConnectSessions.mockImplementation(async () =>
    mockSteps.push('disconnect'),
  );
  signOut.mockImplementation(async () => mockSteps.push('signOut'));
  wipeAllLocalData.mockImplementation(async () => mockSteps.push('wipe'));
});
afterEach(() => {
  jest.useRealTimers();
  delete global.window;
});

it('tells the other tabs, resets the store and wipes, in that order', async () => {
  await deleteAllData()(jest.fn());
  expect(mockSteps).toEqual(ALL);
});

it('goes on after five seconds when the Google sign-out gives no answer', async () => {
  signOut.mockReturnValue(new Promise(() => {}));
  const done = deleteAllData()(jest.fn());
  await jest.advanceTimersByTimeAsync(4999);
  expect(mockSteps).not.toContain('wipe');
  await jest.advanceTimersByTimeAsync(1);
  await done;
  expect(mockSteps).toEqual(ALL.filter(step => step !== 'signOut'));
});

it('counts as running for the other tabs from the first step to the last', async () => {
  const seen = [];
  withWipeLock.mockImplementationOnce(async wipe => {
    seen.push([...mockSteps]);
    await wipe();
    seen.push([...mockSteps]);
  });
  await deleteAllData()(jest.fn());
  expect(seen).toEqual([[], ALL]);
});

it('still ends on the registration page when a step fails', async () => {
  disconnectAllWalletConnectSessions.mockRejectedValue(new Error('offline'));
  signOut.mockRejectedValue(new Error('offline'));
  wipeAllLocalData.mockRejectedValue(new Error('blocked'));
  await deleteAllData()(jest.fn());
  expect(mockSteps.slice(-2)).toEqual(['wiped', '/auth/registration']);
});
