/**
 * @jest-environment jsdom
 *
 * The password asked for before the phrase is shown.
 *
 *   npx jest src/app/verify/verify-login
 */
import React from 'react';
import {act, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {verifySecretAccessPassword} from 'security/secretAccess';
import {allowPhraseAccess} from 'security/phraseAccess';
import VerifyLoginScreen from './page';

jest.mock('react-redux', () => ({
  useDispatch: () => action => action,
  useSelector: selector => selector(),
}));
jest.mock('next/navigation', () => ({
  useRouter: () => ({push: jest.fn(), replace: jest.fn()}),
}));
jest.mock('dok-wallet-blockchain-networks/redux/auth/authSlice', () => ({
  loadingOff: jest.fn(),
  logInSuccess: jest.fn(),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    selectAllWallets: () => [{clientId: 'w1'}],
    selectCurrentWalletClientId: () => 'w1',
  }),
);
jest.mock('components/GoBackButton', () => () => null);
jest.mock('whitelabel/whiteLabelInfo', () => ({getAppSubTitle: () => 'App'}));
jest.mock('theme/ThemeContext', () => ({
  ThemeContext: require('react').createContext({}),
}));
jest.mock('dok-wallet-blockchain-networks/security/vault', () => ({}));
jest.mock('security/secretAccess', () => ({
  secretAccessMessage: jest.requireActual('security/secretAccess')
    .secretAccessMessage,
  verifySecretAccessPassword: jest.fn(),
}));
jest.mock('security/phraseAccess', () => ({allowPhraseAccess: jest.fn()}));

it('Enter pressed several times counts one wrong password, and the next is checked again', async () => {
  let answer;
  verifySecretAccessPassword.mockImplementation(
    () => new Promise(resolve => (answer = resolve)),
  );
  const {container} = render(<VerifyLoginScreen />);
  fireEvent.change(container.querySelector('input'), {
    target: {value: 'Not-this-one-1'},
  });
  const form = container.querySelector('form');
  fireEvent.submit(form);
  fireEvent.submit(form);
  fireEvent.submit(form);
  await waitFor(() => expect(verifySecretAccessPassword).toHaveBeenCalled());
  await act(async () => answer({ok: false, waitSeconds: 0}));
  expect(verifySecretAccessPassword).toHaveBeenCalledTimes(1);
  expect(allowPhraseAccess).not.toHaveBeenCalled();
  fireEvent.submit(form);
  await waitFor(() =>
    expect(verifySecretAccessPassword).toHaveBeenCalledTimes(2),
  );
  await act(async () => answer({ok: false, waitSeconds: 30}));
  expect(screen.getByText(/Try again in 30 seconds/)).toBeTruthy();
  // Storage unavailable: that is no wrong password.
  fireEvent.submit(form);
  await waitFor(() =>
    expect(verifySecretAccessPassword).toHaveBeenCalledTimes(3),
  );
  await act(async () =>
    answer({ok: false, waitSeconds: 0, error: new Error('x')}),
  );
  expect(screen.getByText(/could not be checked/)).toBeTruthy();
  expect(screen.queryByText(/invalid password/)).toBeNull();
});
