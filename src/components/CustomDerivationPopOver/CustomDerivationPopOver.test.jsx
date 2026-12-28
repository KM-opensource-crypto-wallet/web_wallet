/**
 * @jest-environment jsdom
 *
 * A private key that did not reach the clipboard is never called "copied".
 *
 *   npx jest src/components/CustomDerivationPopOver
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {copySecret} from 'utils/copySecret';
import {showToast} from 'utils/toast';
import CustomDerivationPopOver from '.';

jest.mock('react-redux', () => ({
  useDispatch: () => jest.fn(),
  useSelector: () => ({address: '0xother'}),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSlice',
  () => ({}),
);
jest.mock('dok-wallet-blockchain-networks/helper', () => ({}));
jest.mock('utils/toast', () => ({showToast: jest.fn()}));
jest.mock('utils/thunkErrors', () => ({}));
jest.mock('utils/copySecret', () => ({
  copySecret: jest.fn(),
  SECRET_NOT_COPIED_TOAST: {title: 'not copied'},
}));
jest.mock('components/DokPopover', () => {
  const {forwardRef} = jest.requireActual('react');
  return forwardRef(function Popover({children}, ref) {
    return children;
  });
});
jest.mock(
  'components/ModalConfirmTransaction',
  () =>
    function PasswordWindow({onSuccess}) {
      return <button onClick={onSuccess}>password is right</button>;
    },
);

it.each([
  [true, '0xkey', 'Private Key copied'],
  [false, '0xkey', 'not copied'],
  [false, undefined, 'Private key unavailable'],
])('copied: %s, key %s: "%s"', async (isCopied, privateKey, title) => {
  copySecret.mockResolvedValue(isCopied);
  render(
    <CustomDerivationPopOver selectedItem={{address: '0x1', privateKey}} />,
  );
  await act(async () => fireEvent.click(screen.getByText('password is right')));
  expect(showToast.mock.lastCall[0].title).toBe(title);
});
