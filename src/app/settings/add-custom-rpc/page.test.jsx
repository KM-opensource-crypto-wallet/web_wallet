/**
 * @jest-environment jsdom
 *
 * Editing one saved server leaves those of other wallets alone.
 *
 *   npx jest src/app/settings/add-custom-rpc/page.test.jsx
 */
import React from 'react';
import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import {customRpcSlice} from 'dok-wallet-blockchain-networks/redux/customRpc/customRpcSlice';
import AddCustomRpc from './page';

const mockDispatch = jest.fn();
const mockWallets = [
  {clientId: 'w1', walletName: 'One'},
  {clientId: 'w2', walletName: 'Two'},
];
const mockEntry = (walletClientId, customRpcUrl) => ({
  chain_name: 'solana',
  chain_display_name: 'Solana',
  customRpcUrl,
  walletClientId,
});
const mockSaved = {
  solana_w1: mockEntry('w1', 'https://one.example'),
  solana_w2: mockEntry('w2', 'https://two.example'),
  solana_hidden: mockEntry('hidden', 'https://two.example'),
};
let mockQuery = '';

jest.mock('react-redux', () => ({
  useDispatch: () => mockDispatch,
  useSelector: selector => selector(),
}));
jest.mock('next/navigation', () => ({
  useRouter: () => ({back: jest.fn(), push: jest.fn(), replace: jest.fn()}),
  useSearchParams: () => new URLSearchParams(mockQuery),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({selectVisibleWallets: () => mockWallets}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/customRpc/customRpcSelectors',
  () => ({selectAllCustomRpc: () => mockSaved}),
);
jest.mock('dok-wallet-blockchain-networks/helper', () => ({
  isEVMChain: () => false,
  CustomRPCList: [{label: 'Solana', value: 'solana'}],
}));
jest.mock('dok-wallet-blockchain-networks/rpcUrls/rpcUrls', () => ({
  getRPCUrl: () => '',
}));
jest.mock('dok-wallet-blockchain-networks/service/rpcService', () => ({
  validateRpcUrl: jest.fn(),
}));
jest.mock('src/utils/toast', () => ({showToast: jest.fn()}));
jest.mock('components/SelectInput', () => () => null);
jest.mock('components/GoBackButton', () => () => null);

const save = async url => {
  fireEvent.change(screen.getByPlaceholderText('Enter Custom RPC URL'), {
    target: {value: url},
  });
  fireEvent.click(screen.getByText('Update'));
  await waitFor(() => expect(mockDispatch).toHaveBeenCalled());
  const state = customRpcSlice.reducer(
    {customRpcList: mockSaved},
    mockDispatch.mock.calls[0][0],
  );
  return Object.fromEntries(
    Object.entries(state.customRpcList).map(([key, item]) => [
      key,
      item.customRpcUrl,
    ]),
  );
};

beforeEach(() => mockDispatch.mockClear());

it('opens the server of the chosen wallet and changes only that one', async () => {
  mockQuery = 'chain_name=solana&wallet=w2';
  render(<AddCustomRpc />);
  expect(screen.getByDisplayValue('https://two.example')).toBeTruthy();
  expect(await save('https://new.example')).toEqual({
    solana_w1: 'https://one.example',
    solana_w2: 'https://new.example',
    solana_hidden: 'https://two.example',
  });
});

it('a link with the id of a hidden wallet does not open its server', async () => {
  mockQuery = 'chain_name=solana&wallet=hidden';
  render(<AddCustomRpc />);
  expect(screen.getByDisplayValue('https://one.example')).toBeTruthy();
});

it('keeps the choice of wallets when the wallets are refreshed', () => {
  mockQuery = '';
  const page = render(<AddCustomRpc />);
  const ticks = () =>
    screen.getAllByRole('checkbox').map(({checked}) => checked);
  // The first one stands for all wallets.
  expect(ticks()).toEqual([true, true, true]);
  fireEvent.click(screen.getAllByRole('checkbox')[2]);
  // A refresh gives every wallet a new object.
  mockWallets.splice(0, 2, ...mockWallets.map(wallet => ({...wallet})));
  page.rerender(<AddCustomRpc />);
  expect(ticks()).toEqual([false, true, false]);
});
