/**
 * @jest-environment jsdom
 *
 * Wrong passwords on the login page with "Wallet Reset on Failure" on.
 *
 *   npx jest src/app/auth/login/page.test.jsx
 */
import React from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import {handleAttempts} from 'dok-wallet-blockchain-networks/redux/auth/authSlice';
import {deleteAllData} from 'security/deleteAllData';
import {unlockWithPassword} from 'security/unlockFlow';
import LoginPage from './page';

const mockWrong = {code: 'invalid_password'};
const mockDispatch = jest.fn(action => action);
let mockIsResetOn = true;
let mockIsWipeDue = false;
let mockRoute = {route: '/'};
const mockReplace = jest.fn();

jest.mock('react-redux', () => ({
  useDispatch: () => mockDispatch,
  useSelector: selector => selector(),
}));
jest.mock('next/navigation', () => ({
  useRouter: () => ({replace: mockReplace}),
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock('dok-wallet-blockchain-networks/redux/auth/authSlice', () => ({
  handleAttempts: jest.fn(),
  loadingOff: () => ({type: 'loadingOff'}),
  logInSuccess: () => ({type: 'logInSuccess'}),
  resetAttempts: () => ({type: 'resetAttempts'}),
  setLastAttempt: () => ({type: 'setLastAttempt'}),
}));
jest.mock('dok-wallet-blockchain-networks/redux/auth/authSelectors', () => ({
  getAttempts: () => [],
  getIsWipeDue: () => mockIsWipeDue,
  getLastAttempt: () => false,
  getMaxAttempt: () => 5,
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/settings/settingsSelectors',
  () => ({isWalletReset: () => mockIsResetOn}),
);
jest.mock('security/unlockFlow', () => ({
  UNLOCK_ERROR_CODES: {},
  isInvalidPassword: error => error?.code === 'invalid_password',
  unlockWithPassword: jest.fn(),
}));
jest.mock('security/deleteAllData', () => ({
  deleteAllData: jest.fn(() => ({type: 'deleteAllData'})),
}));
jest.mock('services/logger', () => ({captureError: jest.fn()}));
jest.mock('redux/store', () => ({store: {getState: () => ({})}}));
jest.mock('utils/postUnlockRoute', () => ({
  resolvePostUnlockRoute: () => mockRoute,
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice',
  () => ({
    setCurrentTransferSuccess: payload => ({type: 'success', payload}),
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/extraData/extraDataSlice',
  () => ({setRouteStateData: payload => ({type: 'routeState', payload})}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/sellCrypto/sellCryptoSlice',
  () => ({initiateSellCryptoTransfer: () => ({type: 'fillSale'})}),
);
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => ({
  refreshCoins: () => ({type: 'refreshCoins'}),
}));
jest.mock('whitelabel/whiteLabelInfo', () => ({getAppSubTitle: () => 'App'}));
jest.mock('src/utils/common', () => ({
  Constants: {lastAttempt: {title: '', subTitle: ''}},
}));
jest.mock('components/ModalReset', () => () => null);
jest.mock('src/components/ModalInfo', () => () => null);

const typePassword = () => {
  const {container} = render(<LoginPage />);
  fireEvent.change(container.querySelector('input[name="password"]'), {
    target: {value: 'not-this-one'},
  });
  return container.querySelector('form');
};

beforeEach(() => {
  jest.clearAllMocks();
  mockIsResetOn = true;
  mockIsWipeDue = false;
  mockRoute = {route: '/'};
});

it('pressing Enter several times counts one wrong password', async () => {
  let answer;
  unlockWithPassword.mockReturnValue(
    new Promise((_, reject) => (answer = () => reject(mockWrong))),
  );
  handleAttempts.mockReturnValue({payload: undefined});
  const form = typePassword();
  fireEvent.submit(form);
  fireEvent.submit(form);
  fireEvent.submit(form);
  await waitFor(() => expect(unlockWithPassword).toHaveBeenCalled());
  await act(async () => answer());
  await waitFor(() => expect(handleAttempts).toHaveBeenCalled());
  expect(unlockWithPassword).toHaveBeenCalledTimes(1);
  expect(handleAttempts).toHaveBeenCalledTimes(1);
  expect(deleteAllData).not.toHaveBeenCalled();
  // The next one is checked again.
  unlockWithPassword.mockReturnValue(Promise.reject(mockWrong));
  fireEvent.submit(form);
  await waitFor(() => expect(handleAttempts).toHaveBeenCalledTimes(2));
});

it('the last wrong password deletes everything', async () => {
  unlockWithPassword.mockReturnValue(Promise.reject(mockWrong));
  handleAttempts.mockImplementation(() => {
    mockIsWipeDue = true;
    return {payload: {isWipeDue: true}};
  });
  const form = typePassword();
  fireEvent.submit(form);
  await waitFor(() => expect(handleAttempts).toHaveBeenCalled());
  cleanup();
  // The page after it, also when the tab was closed before the wipe ended.
  render(<LoginPage />);
  await waitFor(() => expect(deleteAllData).toHaveBeenCalledTimes(1));
  expect(screen.getByText(/wallets are being deleted/)).toBeTruthy();
});

it('no other guess while everything is being deleted', async () => {
  mockIsWipeDue = true;
  fireEvent.submit(typePassword());
  await act(async () => {});
  expect(unlockWithPassword).not.toHaveBeenCalled();
  expect(deleteAllData).toHaveBeenCalledTimes(1);
});

it('fills in the confirm page of a sale that is waiting, with the keys that are back', async () => {
  unlockWithPassword.mockReturnValue({type: 'unlock'});
  const types = () => mockDispatch.mock.calls.map(([action]) => action?.type);
  mockRoute = {route: '/x', hasWallet: true, replayed: true};
  fireEvent.submit(typePassword());
  await waitFor(() => expect(types()).toContain('refreshCoins'));
  expect(types()).not.toContain('fillSale');
  cleanup();
  mockDispatch.mockClear();
  mockRoute = {...mockRoute, resumesSale: true};
  fireEvent.submit(typePassword());
  await waitFor(() => expect(types()).toContain('fillSale'));
  expect(types().indexOf('fillSale')).toBeGreaterThan(
    types().indexOf('unlock'),
  );
  expect(mockDispatch).toHaveBeenCalledWith({
    type: 'routeState',
    payload: {transfer: {fromScreen: 'SellCrypto'}},
  });
});

it('with the setting off nothing is counted', async () => {
  mockIsResetOn = false;
  unlockWithPassword.mockReturnValue(Promise.reject(mockWrong));
  fireEvent.submit(typePassword());
  await waitFor(() =>
    expect(mockDispatch).toHaveBeenCalledWith({type: 'loadingOff'}),
  );
  expect(handleAttempts).not.toHaveBeenCalled();
});

it('the button is off while the password is checked, and on again after a wrong one', async () => {
  mockIsResetOn = false;
  let answer;
  unlockWithPassword.mockReturnValue(
    new Promise((_, reject) => (answer = () => reject(mockWrong))),
  );
  fireEvent.submit(typePassword());
  const button = await screen.findByText('Signing in…');
  expect(button.disabled).toBe(true);
  await act(async () => answer());
  expect(screen.getByText('Sign in', {selector: 'button'}).disabled).toBe(
    false,
  );
});

it('the button stays off until the next page is shown', async () => {
  let showPage;
  mockReplace.mockReturnValueOnce(new Promise(done => (showPage = done)));
  unlockWithPassword.mockReturnValue({type: 'unlock'});
  const form = typePassword();
  fireEvent.submit(form);
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
  await act(async () => {});
  expect(screen.getByText('Signing in…').disabled).toBe(true);
  fireEvent.submit(form);
  await act(async () => {});
  expect(unlockWithPassword).toHaveBeenCalledTimes(1);
  await act(async () => showPage());
  expect(screen.queryByText('Signing in…')).toBeNull();
});
