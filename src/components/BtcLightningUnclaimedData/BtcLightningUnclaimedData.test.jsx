/**
 * @jest-environment jsdom
 *
 * A deposit that its fee would use up cannot be approved.
 *
 *   npx jest src/components/BtcLightningUnclaimedData
 */
import React from 'react';
import {render, screen} from '@testing-library/react';
import {BtcLightningUnclaimedData} from '.';

let mockDeposits = [];
jest.mock('react-redux', () => ({
  useSelector: selector => selector(),
  useDispatch: () => jest.fn(),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({selectCurrentCoin: () => ({listOfUnClaimedDeposits: mockDeposits})}),
);
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => ({
  handleUnclaimedData: jest.fn(),
}));
jest.mock('dok-wallet-blockchain-networks/config/config', () => ({config: {}}));
jest.mock('dok-wallet-blockchain-networks/helper', () => ({
  getCustomizePublicAddress: value => value,
}));
jest.mock('components/ModalConfirmTransaction', () => () => null);
jest.mock('utils/toast', () => ({showToast: jest.fn()}));

it.each([
  ['0.00004700', false],
  ['0', true],
  ['-0.00000120', true],
])('receives %s: blocked %s', (receivedAmount, isBlocked) => {
  mockDeposits = [
    {txid: 'a', vout: 0, amount: '0.00005', fees: '0', receivedAmount},
  ];
  render(<BtcLightningUnclaimedData hideModal={jest.fn()} />);
  expect(!!screen.queryByText(/Too small to claim now/)).toBe(isBlocked);
  expect(screen.getByRole('button', {name: 'Approve'}).disabled).toBe(
    isBlocked,
  );
});
