/** @jest-environment jsdom */
/**
 * The password window: a right password confirms, unless the window was closed
 * while it was being checked.
 *
 *   npx jest src/components/ModalConfirmTransaction
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {verifySecretAccessPassword} from 'security/secretAccess';
import ModalConfirmTransaction from '.';

jest.mock('dok-wallet-blockchain-networks/security/vault', () => ({}));
jest.mock('security/secretAccess', () => ({
  secretAccessMessage: jest.requireActual('security/secretAccess')
    .secretAccessMessage,
  verifySecretAccessPassword: jest.fn(),
}));
jest.mock('assets/images/icons', () => ({__esModule: true, default: {}}));

const setUp = async () => {
  let answer;
  verifySecretAccessPassword.mockReturnValueOnce(
    new Promise(resolve => {
      answer = resolve;
    }),
  );
  const onSuccess = jest.fn();
  const element = visible => (
    <ModalConfirmTransaction
      visible={visible}
      hideModal={jest.fn()}
      onSuccess={onSuccess}
    />
  );
  const {rerender} = render(element(true));
  const input = document.querySelector('input[name="currentPassword"]');
  await act(async () => {
    fireEvent.change(input, {target: {value: 'Password1!'}});
  });
  await act(async () => {
    fireEvent.keyDown(input, {key: 'Enter'});
  });
  expect(verifySecretAccessPassword).toHaveBeenCalled();
  return {
    onSuccess,
    setVisible: visible => act(async () => rerender(element(visible))),
    answer: (result = {ok: true}) => act(async () => answer(result)),
  };
};

it('confirms once the password is right', async () => {
  const modal = await setUp();
  expect(screen.getByText(/enter your password/)).toBeTruthy();
  await modal.answer();
  expect(modal.onSuccess).toHaveBeenCalledTimes(1);
});

it.each([
  [{ok: false, waitSeconds: 0}, '* Wrong password'],
  [
    {ok: false, waitSeconds: 0, error: new Error('storage unavailable')},
    'Your password could not be checked. Please try again.',
  ],
])('says why it did not confirm: %j', async (result, text) => {
  const modal = await setUp();
  await modal.answer(result);
  expect(screen.getByText(text)).toBeTruthy();
  expect(modal.onSuccess).not.toHaveBeenCalled();
});

it('confirms nothing when it was closed during the check', async () => {
  const modal = await setUp();
  await modal.setVisible(false);
  await modal.answer();
  expect(modal.onSuccess).not.toHaveBeenCalled();
});

it('confirms nothing for an opening that was closed and opened again', async () => {
  const modal = await setUp();
  await modal.setVisible(false);
  await modal.setVisible(true);
  await modal.answer();
  expect(modal.onSuccess).not.toHaveBeenCalled();
});
