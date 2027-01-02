/**
 * @jest-environment jsdom
 *
 * A refresh of the balances leaves the search of the coin list as it is, on
 * the home page and in Manage coins. The home page reads a balance it could not
 * read again when the internet is back.
 *
 *   npx jest src/components/Home/Home.test.jsx
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {refreshCoins} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';
import ManageCoins from 'src/app/wallet/[clientId]/manage-coins/page';
import Home from '.';

let mockCoins;
let mockUpdate;
let mockOpenWallet = null;
// Every coin list of the store is `mockCoins`; a refresh gives a new one.
jest.mock('react-redux', () => ({
  shallowEqual: jest.fn(),
  useDispatch: () => () => ({
    unwrap: async () => null,
    catch: () => {},
  }),
  useStore: () => ({getState: () => ({})}),
  useSelector: selector => {
    const [, update] = jest.requireActual('react').useState(0);
    mockUpdate = () => update(count => count + 1);
    return selector({});
  },
}));
jest.mock('next/navigation', () => ({
  useParams: () => ({clientId: 'w'}),
  useRouter: () => ({push: jest.fn()}),
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock('next/link', () => () => null);
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    countTotalAssets: () => '0',
    getEthereumCoin: () => null,
    isBatchDelegationExposed: () => false,
    isImportWalletWithPrivateKey: () => false,
    selectCoinsForCurrentWallet: () => mockCoins,
    selectCurrentWallet: () => mockOpenWallet,
    selectCurrentWalletSortOption: () => 'default',
    selectIsBackedUp: () => true,
    selectUserCoins: () => mockCoins,
  }),
);
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => ({
  checkBatchDelegation: jest.fn(),
  refreshCoins: jest.fn(),
  setCurrentCoin: jest.fn(),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/settings/settingsSelectors',
  () => ({getLocalCurrency: () => 'USD'}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/walletConnect/walletConnectSlice',
  () => ({}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/walletConnect/walletConnectSelectors',
  () => ({
    selectRequestedModalVisible: () => false,
    selectTransactionModalVisible: () => false,
  }),
);
const mockAsked = {};
jest.mock(
  'dok-wallet-blockchain-networks/redux/currency/currencySelectors',
  () => ({
    getNewsMessage: () => null,
    isAskedBackedUpModal: () => mockAsked,
    selectAllNewCoins: () => null,
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/currency/currencySlice',
  () => ({}),
);
jest.mock('data/currency', () => ({currencySymbol: {}}));
jest.mock('assets/images/icons', () => ({__esModule: true, default: {}}));
const mockCoinNames = ({list}) =>
  list.map(({name, totalAmount}) => (
    <span key={name} role='listitem'>{`${name} ${totalAmount}`}</span>
  ));
jest.mock('components/CryptoList', () => props => mockCoinNames(props));
jest.mock(
  'components/DraggableCryptoList',
  () => props => mockCoinNames(props),
);
jest.mock('components/WalletConnectStatus', () => () => null);
jest.mock('components/WalletConnectRequestModal', () => () => null);
jest.mock('components/WalletConnectTransactionModal', () => () => null);
jest.mock('components/SortMenu', () => () => null);
jest.mock('components/UnreadNote', () => () => null);
jest.mock('components/ModalBatchDelegation', () => () => null);
jest.mock('components/VerifyInfo', () => ({VerifyInfoModal: () => null}));
jest.mock('components/MissingAddressesNotice', () => () => null);
jest.mock('components/BatchTransactionBanner', () => () => null);
jest.mock('components/CoinSyncBanner', () => () => null);
jest.mock('components/ModalAddCoins', () => () => null);
jest.mock('components/ModalAddToken', () => () => null);
jest.mock('components/PageTitle', () => () => null);

const coins = amount => [
  {_id: '1', name: 'Bitcoin', symbol: 'BTC', totalAmount: amount},
  {_id: '2', name: 'Tether', symbol: 'USDT', totalAmount: amount},
];
const shown = () =>
  screen.getAllByRole('listitem').map(({textContent}) => textContent);

it.each([
  ['the home page', Home],
  ['Manage coins', ManageCoins],
])('keeps the search of %s after a refresh', async (_, Page) => {
  mockCoins = coins(1);
  await act(async () => render(<Page />));
  expect(shown()).toEqual(['Bitcoin 1', 'Tether 1']);

  const field = screen.getByPlaceholderText('Search');
  await act(async () => fireEvent.change(field, {target: {value: 'usd'}}));
  expect(shown()).toEqual(['Tether 1']);

  mockCoins = coins(2);
  await act(async () => mockUpdate());
  expect(shown()).toEqual(['Tether 2']);

  await act(async () => fireEvent.change(field, {target: {value: ''}}));
  expect(shown()).toEqual(['Bitcoin 2', 'Tether 2']);
});

it.each([
  ['does not keep a balance it could not read', {isBalanceUnread: true}, 1],
  ['does not ask again for balances it has', {}, 0],
])('%s when the internet is back', async (_, state, times) => {
  mockCoins = coins(1);
  mockOpenWallet = {clientId: 'w', coins: [{...mockCoins[0], ...state}]};
  await act(async () => render(<Home />));
  refreshCoins.mockClear();
  await act(async () => window.dispatchEvent(new Event('online')));
  expect(refreshCoins).toHaveBeenCalledTimes(times);
});
