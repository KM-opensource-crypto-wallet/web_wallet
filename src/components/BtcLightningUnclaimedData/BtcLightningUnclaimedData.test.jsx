/**
 * @jest-environment jsdom
 *
 * A deposit that its fee would use up cannot be approved.
 *
 *   npx jest src/components/BtcLightningUnclaimedData
 */
import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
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
jest.mock(
  'components/ModalConfirmTransaction',
  () =>
    function PasswordWindow({visible}) {
      return visible ? <p>Password window</p> : null;
    },
);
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

describe('while the password for one deposit is asked', () => {
  const first = {
    txid: 'a',
    vout: 0,
    amount: '0.00005',
    fees: '0',
    receivedAmount: '0.00004',
  };
  const second = {...first, txid: 'b'};
  // Taps Approve for `first`; the returned `show` changes the list.
  const askForFirst = () => {
    mockDeposits = [first, second];
    const {rerender} = render(
      <BtcLightningUnclaimedData hideModal={jest.fn()} />,
    );
    fireEvent.click(screen.getAllByRole('button', {name: 'Approve'})[0]);
    expect(screen.queryByText('Password window')).not.toBeNull();
    return deposits => {
      mockDeposits = deposits;
      rerender(<BtcLightningUnclaimedData hideModal={jest.fn()} />);
    };
  };

  it.each([
    ['was gone', [second]],
    ['was too small', [{...first, receivedAmount: '0'}, second]],
  ])('does not open again by itself for a deposit that %s', (_, meanwhile) => {
    const show = askForFirst();
    show(meanwhile);
    show([first, second]);
    expect(screen.queryByText('Password window')).toBeNull();
  });

  it.each([
    ['stays open for the same deposit', [second, first], true],
    ['closes when the deposit is gone', [second], false],
    [
      'closes when the fee now uses the deposit up',
      [{...first, receivedAmount: '0'}, second],
      false,
    ],
  ])('%s', (_, depositsNow, isOpen) => {
    askForFirst()(depositsNow);
    expect(!!screen.queryByText('Password window')).toBe(isOpen);
  });
});
