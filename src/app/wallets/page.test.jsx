/**
 * @jest-environment jsdom
 *
 * Opening a wallet from the list refreshes that wallet, not the one that was
 * open before: its rates can be gone (the currency changed while it was
 * hidden, or its refresh failed).
 *
 *   npx jest src/app/wallets/page.test.jsx
 */
import React from 'react';
import {act, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {toast} from 'react-toastify';
import {findHiddenWalletByCode} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';
import Wallets from './page';

const mockWallets = [
  {
    clientId: 'a',
    walletName: 'Main',
    coins: [
      {isInWallet: true, totalCourse: '5', totalBalanceCourse: '105'},
      {isInWallet: false, totalCourse: '7'},
    ],
  },
  {clientId: 'b', walletName: 'Savings', coins: []},
  {clientId: 'h', walletName: 'Hidden', isHidden: true},
];
const mockDispatched = [];
let mockSortOption = 'default';
const mockPush = jest.fn();
jest.mock('react-redux', () => ({
  useSelector: selector => selector(),
  useDispatch: () => action => {
    mockDispatched.push(action);
  },
}));
jest.mock('next/navigation', () => ({useRouter: () => ({push: mockPush})}));
jest.mock('next/image', () => () => null);
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    isWalletHiddenAndLocked: wallet => !!wallet.isHidden,
    selectAllWallets: () => mockWallets,
    selectCurrentWallet: () => mockWallets[0],
    selectRefreshingWalletClientId: () => null,
  }),
);
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => ({
  findHiddenWalletByCode: jest.fn(async () => ({
    matched: true,
    clientId: 'h',
  })),
  refreshCoins: payload => ['refresh', payload],
  setCurrentWalletClientId: clientId => ['open', clientId],
  sortWallets: payload => ['sort', payload],
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/settings/settingsSelectors',
  () => ({
    getLocalCurrency: () => 'USD',
    getWalletsSortOption: () => mockSortOption,
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/settings/settingsSlice',
  () => ({
    setWalletsSortOption: jest.fn(),
  }),
);
jest.mock('data/currency', () => ({currencySymbol: {}}));
jest.mock('redux/store', () => ({store: {getState: () => ({})}}));
jest.mock('theme/ThemeContext', () => ({
  ThemeContext: require('react').createContext({themeType: 'light'}),
}));
jest.mock('assets/images/icons/pngIcon', () => ({getPngIcons: () => ({})}));
jest.mock('src/assets/images/icons', () => ({}));
jest.mock('whitelabel/whiteLabelInfo', () => ({getAppIcon: () => ''}));
jest.mock('components/SortMenu', () => () => null);
jest.mock('components/ModalCreateWallet', () => () => null);
jest.mock('components/RefreshWalletsButton', () => () => null);
jest.mock('components/PageTitle', () => () => null);
jest.mock(
  'components/Sortable/sortable',
  () =>
    function Item({children}) {
      return typeof children === 'function'
        ? children({title: 'drag'})
        : children;
    },
);

it('refreshes the wallet it opens', async () => {
  render(<Wallets />);
  await act(async () => fireEvent.click(screen.getByText('Savings')));
  expect(mockPush).toHaveBeenCalled();
  expect(mockDispatched).toContainEqual(['open', 'b']);
  expect(mockDispatched.filter(([type]) => type === 'refresh')).toEqual([
    ['refresh', {walletClientId: 'b'}],
  ]);
});

it('counts what is staked in the total of a wallet', () => {
  render(<Wallets />);
  screen.getByText('105.00', {exact: false});
});

it.each([
  ['value_desc', [['sort', {sortOption: 'value_desc'}]]],
  ['default', []],
])('sorted by %s it is put in order when it opens', (option, expected) => {
  mockSortOption = option;
  mockDispatched.length = 0;
  render(<Wallets />);
  expect(mockDispatched).toEqual(expected);
});

it('cannot be dragged while a search shows a part of the list', async () => {
  render(<Wallets />);
  expect(screen.getAllByTitle('drag')).toHaveLength(2);
  // The code of the hidden wallet, and a part of another name.
  fireEvent.change(screen.getByPlaceholderText('Search'), {
    target: {value: 'saving'},
  });
  await screen.findByText('Hidden');
  screen.getByText('Savings');
  expect(screen.queryByTitle('drag')).toBeNull();
});

it('says so when too many codes were tried', async () => {
  const note = jest.spyOn(toast, 'warning').mockImplementation(() => {});
  findHiddenWalletByCode.mockResolvedValueOnce({
    matched: false,
    isLimited: true,
  });
  render(<Wallets />);
  fireEvent.change(screen.getByPlaceholderText('Search'), {
    target: {value: 'guess 11'},
  });
  await waitFor(() =>
    expect(note).toHaveBeenCalledWith(expect.stringMatching(/Too many/)),
  );
});
