/**
 * @jest-environment jsdom
 *
 * "Export addresses" of a coin without extra addresses gives its own address:
 * it used to do nothing.
 *
 *   npx jest custom-derivation/page.test.jsx
 */
import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import {downloadCsv} from 'utils/common';
import CustomDerivation from './page';

let mockCoin;
jest.mock('react-redux', () => ({
  useDispatch: () => jest.fn(),
  useSelector: selector => selector(),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    isAdding50MoreAddresses: () => false,
    selectCurrentCoin: () => mockCoin,
  }),
);
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => ({
  add50AddressesOnCurrentCoin: jest.fn(),
  addCustomDeriveAddress: jest.fn(),
}));
jest.mock('utils/common', () => ({downloadCsv: jest.fn()}));
jest.mock('next/navigation', () => ({useRouter: () => ({push: jest.fn()})}));
jest.mock('next/image', () => () => null);
jest.mock('src/hooks/useAppRoutes', () => ({
  useAppRoutes: () => ({coin: {}, wallet: {}}),
}));
jest.mock('components/GoBackButton', () => () => null);
jest.mock('components/SelectInputExchange', () => () => null);
jest.mock('components/AddressTypeBadge', () => () => null);
jest.mock('components/CustomDerivationPopOver', () => () => null);

it.each([
  [undefined, [{address: '0xown', derivePath: undefined}]],
  [[], [{address: '0xown', derivePath: undefined}]],
  [
    [
      {address: '0x2', derivePath: 'm/2', privateKey: 'never'},
      {address: '0xown', derivePath: 'm/1', privateKey: 'never'},
    ],
    [
      {address: '0xown', derivePath: 'm/1'},
      {address: '0x2', derivePath: 'm/2'},
    ],
  ],
])('exports the addresses of %j', (deriveAddresses, expected) => {
  mockCoin = {chain_name: 'ethereum', address: '0xown', deriveAddresses};
  render(<CustomDerivation />);
  fireEvent.click(screen.getByText('Export addresses'));
  expect(downloadCsv.mock.lastCall[0]).toEqual(expected);
});
