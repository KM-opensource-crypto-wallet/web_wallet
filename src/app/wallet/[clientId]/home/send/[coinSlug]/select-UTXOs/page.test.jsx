/**
 * @jest-environment jsdom
 *
 * Coins to pick by hand: two coins of one transaction are two rows, the sums
 * are exact, and a coin without an address does not load forever.
 *
 *   npx jest select-UTXOs/page.test.jsx
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {setCurrentTransferData} from 'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice';
import SelectUTXOs from './page';

let mockCoin;
jest.mock('react-redux', () => ({
  useDispatch: () => () => ({unwrap: async () => {}}),
  useSelector: selector => selector(),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({selectCurrentCoin: () => mockCoin}),
);
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => ({
  refreshCurrentCoin: jest.fn(),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice',
  () => ({
    clearSelectedUTXOs: jest.fn(),
    setCurrentTransferData: jest.fn(),
  }),
);
jest.mock('next/navigation', () => ({
  useRouter: () => ({push: jest.fn(), replace: jest.fn()}),
}));
jest.mock('src/hooks/useAppRoutes', () => ({
  useAppRoutes: () => ({coin: {sendFunds: () => '/send'}, home: () => '/'}),
}));
jest.mock('components/PageTitle', () => () => null);
jest.mock('components/AddressTypeBadge', () => () => null);
jest.mock(
  'components/Loading',
  () =>
    function Loading() {
      return <span>loading</span>;
    },
);

const TX = 'ab'.repeat(32);
const coin = (vout, value) => ({txid: TX, vout, value, fromAddress: 'bc1qme'});

it('shows both coins of one transaction with their exact sum', async () => {
  const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
  mockCoin = {
    _id: 'btc',
    address: 'bc1qme',
    chain_name: 'bitcoin',
    UTXOs: [{label: 'bc1qme', data: [coin(1, 0.2), coin(0, 0.1)]}],
  };
  await act(async () => render(<SelectUTXOs />));
  // Not 0.30000000000000004.
  expect(screen.getByTitle('bc1qme').textContent).toMatch(/\(0\.3\)$/);
  expect(screen.getAllByTitle(TX).map(({textContent}) => textContent)).toEqual([
    expect.stringMatching(/^0\. abab.*\(0\.1\)$/),
    expect.stringMatching(/^1\. abab.*\(0\.2\)$/),
  ]);
  // React names two rows with one key here.
  expect(errors).not.toHaveBeenCalled();

  // One of the two can be picked alone.
  await act(async () => fireEvent.click(screen.getAllByRole('checkbox')[2]));
  await act(async () => fireEvent.click(screen.getByText(/continue/i)));
  const [{selectedUTXOs, selectedUTXOsValue}] =
    setCurrentTransferData.mock.lastCall;
  expect(selectedUTXOs.map(({vout}) => vout)).toEqual([1]);
  expect(selectedUTXOsValue).toBe('0.2');
});

it('does not load forever without an address', async () => {
  mockCoin = {_id: 'btc', chain_name: 'bitcoin'};
  await act(async () => render(<SelectUTXOs />));
  expect(screen.queryByText('loading')).toBeNull();
});
