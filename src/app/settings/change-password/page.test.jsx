/**
 * @jest-environment jsdom
 *
 * The current password on this page has the same limit as in front of a
 * payment, or it could be guessed here as often as one likes.
 *
 *   npx jest src/app/settings/change-password/page.test.jsx
 */
import React from 'react';
import {act, fireEvent, render, screen, waitFor} from '@testing-library/react';
import * as vault from 'dok-wallet-blockchain-networks/security/vault';
import {verifySecretAccessPassword} from 'security/secretAccess';
import {captureError} from 'services/logger';
import {toast} from 'react-toastify';
import ChangePassword from './page';

const mockRouter = {replace: jest.fn()};

jest.mock('react-redux', () => ({
  useDispatch: () => action => action,
}));
jest.mock('next/navigation', () => ({useRouter: () => mockRouter}));
jest.mock('dok-wallet-blockchain-networks/security/vault', () => ({
  changePassword: jest.fn(),
}));
jest.mock('security/secretAccess', () => ({
  verifySecretAccessPassword: jest.fn(),
  secretAccessWaitMessage: seconds => `Wait ${seconds} seconds.`,
}));
jest.mock('security/logOut', () => ({logOutAllTabs: jest.fn()}));
jest.mock('dok-wallet-blockchain-networks/redux/auth/authSlice', () => ({
  changePasswordSuccess: jest.fn(),
}));
jest.mock('services/logger', () => ({captureError: jest.fn()}));
jest.mock('react-toastify', () => ({
  toast: {error: jest.fn(), success: jest.fn()},
}));
jest.mock('components/GoBackButton', () => () => null);

const submit = () => {
  const {container} = render(<ChangePassword />);
  const [current, next, again] = container.querySelectorAll('input');
  fireEvent.change(current, {target: {value: 'Old-pass-123'}});
  fireEvent.change(next, {target: {value: 'New-pass-123!'}});
  fireEvent.change(again, {target: {value: 'New-pass-123!'}});
  fireEvent.submit(container.querySelector('form'));
  return container.querySelector('form');
};

beforeEach(() => jest.clearAllMocks());

it('a wrong password is counted and never reaches the vault', async () => {
  verifySecretAccessPassword.mockResolvedValue({ok: false, waitSeconds: 0});
  submit();
  expect(
    await screen.findByText('* You have entered an invalid password'),
  ).toBeTruthy();
  expect(vault.changePassword).not.toHaveBeenCalled();
});

it('says how long to wait after too many wrong ones', async () => {
  verifySecretAccessPassword.mockResolvedValue({ok: false, waitSeconds: 30});
  submit();
  expect(await screen.findByText('* Wait 30 seconds.')).toBeTruthy();
  expect(vault.changePassword).not.toHaveBeenCalled();
});

it('sent several times, one password is checked once', async () => {
  let answer;
  verifySecretAccessPassword.mockImplementation(
    () => new Promise(resolve => (answer = resolve)),
  );
  const form = submit();
  fireEvent.submit(form);
  fireEvent.submit(form);
  await waitFor(() => expect(verifySecretAccessPassword).toHaveBeenCalled());
  await act(async () => answer({ok: false, waitSeconds: 0}));
  expect(verifySecretAccessPassword).toHaveBeenCalledTimes(1);
});

it('one that could not be checked is no wrong one', async () => {
  verifySecretAccessPassword.mockResolvedValue({
    ok: false,
    waitSeconds: 0,
    error: new Error('storage'),
  });
  submit();
  await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
  expect(captureError).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/invalid password/)).toBeNull();
  expect(vault.changePassword).not.toHaveBeenCalled();
});

it('the right one changes the password', async () => {
  verifySecretAccessPassword.mockResolvedValue({ok: true, waitSeconds: 0});
  submit();
  await waitFor(() =>
    expect(vault.changePassword).toHaveBeenCalledWith(
      'Old-pass-123',
      'New-pass-123!',
    ),
  );
  await waitFor(() =>
    expect(mockRouter.replace).toHaveBeenCalledWith('/auth/login'),
  );
});
