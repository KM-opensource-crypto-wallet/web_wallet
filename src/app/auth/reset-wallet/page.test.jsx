/**
 * @jest-environment jsdom
 *
 * "Create wallet" promises a new phrase: nothing typed on the import pages
 * before may be left.
 *
 *   npx jest src/app/auth/reset-wallet
 */
import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import {extraDataSlice} from 'dok-wallet-blockchain-networks/redux/extraData/extraDataSlice';
import ResetWallet from './page';

const mockPush = jest.fn();
const mockDispatch = jest.fn();
jest.mock('react-redux', () => ({useDispatch: () => mockDispatch}));
jest.mock('next/navigation', () => ({
  useRouter: () => ({push: mockPush}),
  useSearchParams: () => new URLSearchParams('import=1&address=0xaaa'),
}));
jest.mock('whitelabel/whiteLabelInfo', () => ({getAppAssets: () => null}));
jest.mock('theme/ThemeContext', () => ({
  ThemeContext: require('react').createContext({themeType: 'light'}),
}));
jest.mock('assets/images/icons/create_wallet.svg', () => () => null);
jest.mock('assets/images/icons/import_wallet.svg', () => () => null);

it('clears what was typed for an import', () => {
  render(<ResetWallet />);
  fireEvent.click(screen.getByText('Create Wallet'));
  const state = mockDispatch.mock.calls.reduce(
    (previous, [action]) => extraDataSlice.reducer(previous, action),
    {phrase: 'typed', privateKey: 'typed', chain_name: 'bitcoin'},
  );
  expect(state).toEqual({phrase: null, privateKey: null, chain_name: null});
  expect(mockPush).toHaveBeenCalledWith('/auth/create-wallet?address=0xaaa');
});
