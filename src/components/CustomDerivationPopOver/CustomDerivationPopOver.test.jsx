/**
 * @jest-environment jsdom
 *
 * A private key that did not reach the clipboard is never called "copied", and
 * an address of the wallet that would come back is not offered to be deleted.
 *
 *   npx jest src/components/CustomDerivationPopOver
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {copySecret} from 'utils/copySecret';
import {getCopyablePrivateKey} from 'dok-wallet-blockchain-networks/helper/copyablePrivateKey';
import {showToast} from 'utils/toast';
import CustomDerivationPopOver from '.';

let mockCoin;
beforeEach(() => {
  mockCoin = {chain_name: 'ethereum', address: '0xother'};
});
jest.mock('react-redux', () => ({
  useDispatch: () => jest.fn(),
  useSelector: () => mockCoin,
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
// Both load a library that needs TextEncoder, which jsdom lacks.
jest.mock('dok-wallet-blockchain-networks/helper/copyablePrivateKey', () => ({
  getCopyablePrivateKey: jest.fn((coin, item) => item.privateKey || null),
}));
jest.mock('dok-wallet-blockchain-networks/service/bitcoinHdAddress', () => ({
  isListedByWallet: (coin, item) =>
    coin.chain_name === 'bitcoin' && !item.isCustom,
}));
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

const BITCOIN = {chain_name: 'bitcoin', address: 'bc1first'};
const OWN = {address: 'bc1second', derivePath: "m/84'/0'/0'/0/1"};

it('copies the key of a Bitcoin address that has none of its own', async () => {
  mockCoin = BITCOIN;
  getCopyablePrivateKey.mockReturnValueOnce('key-of-the-account');
  copySecret.mockResolvedValue(true);
  render(<CustomDerivationPopOver selectedItem={OWN} />);
  await act(async () => fireEvent.click(screen.getByText('password is right')));
  expect(getCopyablePrivateKey).toHaveBeenLastCalledWith(BITCOIN, OWN);
  expect(copySecret).toHaveBeenLastCalledWith('key-of-the-account');
});

it.each([
  ['an own Bitcoin address', () => BITCOIN, OWN, false],
  ['one the user typed in', () => BITCOIN, {...OWN, isCustom: true}, true],
  ['an Ethereum address', () => mockCoin, {address: '0x1'}, true],
  ['the address in use', () => mockCoin, {address: '0xother'}, false],
])('offers to delete %s or not', (_name, coin, item, isOffered) => {
  mockCoin = coin();
  render(<CustomDerivationPopOver selectedItem={item} />);
  expect(!!screen.queryByText('Delete')).toBe(isOffered);
});
