/**
 * @jest-environment jsdom
 *
 * Lightning deposits that wait to be claimed. The window opens by itself only
 * for one that is worth claiming; the button opens it for any, because the
 * window is the only place that shows a small deposit.
 *
 *   npx jest src/components/Send/Send.test.jsx
 */
import React from 'react';
import {act, cleanup, fireEvent, render, screen} from '@testing-library/react';
import {copySecret} from 'utils/copySecret';
import {showToast} from 'utils/toast';
import {clearSelectedUTXOs} from 'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice';
import {refreshCurrentCoin} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';
import SendScreen from '.';

let mockDeposits;
let mockMarks;
let mockHasNativeCoin = true;
jest.mock('react-redux', () => ({
  useSelector: selector => selector(),
  useDispatch: () => () => ({unwrap: async () => {}}),
}));
jest.mock('next/navigation', () => ({useRouter: () => ({push: jest.fn()})}));
jest.mock('next/image', () => () => null);
jest.mock(
  'next/link',
  () =>
    function Link({href, onClick, children}) {
      return (
        <a href={href} onClick={onClick}>
          {children}
        </a>
      );
    },
);
jest.mock('src/hooks/useAppRoutes', () => ({
  useAppRoutes: () => ({
    coin: {sendFunds: () => '/send', receiveFunds: () => '/receive'},
  }),
}));
jest.mock('utils/thunkErrors', () => ({reportThunkRejection: jest.fn()}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    checkIsNativeCoinAvailable: () => mockHasNativeCoin,
    getCurrentWalletIsAddMoreAddressPopupHidden: () => true,
    isImportWalletWithPrivateKey: () => false,
    selectCurrentCoin: () => ({
      _id: 'ln',
      name: 'Lightning',
      symbol: 'BTC',
      chain_name: 'bitcoin_lightning',
      address: 'user@spark',
      listOfUnClaimedDeposits: mockDeposits,
      ...mockMarks,
    }),
  }),
);
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => ({
  refreshCurrentCoin: jest.fn(),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/settings/settingsSelectors',
  () => ({getLocalCurrency: () => 'USD'}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice',
  () => ({clearSelectedUTXOs: jest.fn()}),
);
jest.mock('dok-wallet-blockchain-networks/service/bitcoinHdAddress', () => ({
  getVisibleDeriveAddresses: () => [],
}));
jest.mock('data/currency', () => ({currencySymbol: {}}));
jest.mock('assets/images/send', () => ({__esModule: true, default: {}}));
jest.mock('assets/images/icons', () => ({__esModule: true, default: {}}));
jest.mock('utils/copySecret', () => ({
  copySecret: jest.fn(),
  SECRET_NOT_COPIED_TOAST: {title: 'not copied'},
}));
jest.mock('utils/toast', () => ({showToast: jest.fn()}));
jest.mock('components/GoBackButton', () => () => null);
jest.mock('components/Loading', () => () => null);
jest.mock(
  'components/ModalConfirmTransaction',
  () =>
    function PasswordWindow({onSuccess}) {
      return <button onClick={onSuccess}>password is right</button>;
    },
);
jest.mock('components/AddressSelectorSheet', () => () => null);
jest.mock('components/AddressSelectorTrigger', () => () => null);
jest.mock('components/AddressTypeBadge', () => () => null);
jest.mock('components/SendPopOver', () => () => null);
jest.mock(
  'components/ModalUnclaimedDeposit',
  () =>
    function Window({visible, hideModal}) {
      return visible ? <button onClick={hideModal}>close window</button> : null;
    },
);

const open = async receivedAmounts => {
  mockDeposits = receivedAmounts.map((receivedAmount, vout) => ({
    txid: 'a',
    vout,
    receivedAmount,
  }));
  await act(async () => render(<SendScreen />));
};
const button = () => screen.queryByText(/^DEPOSITS WAITING/);
const isWindowOpen = () => !!screen.queryByText('close window');

it('opens the window by hand for a deposit smaller than its fee', async () => {
  await open(['-0.000001']);
  expect(isWindowOpen()).toBe(false);
  fireEvent.click(button());
  expect(isWindowOpen()).toBe(true);
});

it('keeps the button after the window opened by itself', async () => {
  await open(['0.0001', '0']);
  expect(isWindowOpen()).toBe(true);
  fireEvent.click(screen.getByText('close window'));
  expect(isWindowOpen()).toBe(false);
  expect(button().textContent).toBe('DEPOSITS WAITING (2)');
});

it('shows no button without deposits', async () => {
  await open([]);
  expect(button()).toBeNull();
  expect(isWindowOpen()).toBe(false);
});

it('says that the balance could not be read', async () => {
  mockMarks = {isBalanceUnread: true};
  await open([]);
  expect(screen.getByRole('status').textContent).toBe(
    'The balance could not be updated. The amount shown may be wrong.',
  );
});

it('says nothing after a refresh that worked', async () => {
  mockMarks = {isBalanceUnread: false, isPriceUnread: false};
  await open([]);
  expect(screen.queryByRole('status')).toBeNull();
});

it('asks for the delegation, which shows the button to remove it', async () => {
  await open([]);
  expect(refreshCurrentCoin.mock.calls[0][0].isFetchDelegation).toBe(true);
});

describe('the private key', () => {
  const copy = async (privateKey, isCopied) => {
    mockMarks = {privateKey};
    copySecret.mockResolvedValue(isCopied);
    showToast.mockClear();
    await open([]);
    await act(async () =>
      fireEvent.click(screen.getByText('password is right')),
    );
    return showToast.mock.lastCall?.[0]?.title;
  };

  it('says when the browser did not copy it', async () => {
    expect(await copy('0xkey', false)).toBe('not copied');
  });

  it('says when it is not in memory', async () => {
    expect(await copy(undefined, false)).toBe('Private key unavailable');
  });

  it('shows no error after a copy', async () => {
    expect(await copy('0xkey', true)).toBeUndefined();
  });
});

describe('Send', () => {
  const press = async hasNativeCoin => {
    mockHasNativeCoin = hasNativeCoin;
    mockMarks = {chain_display_name: 'Ethereum', name: 'Tether'};
    showToast.mockClear();
    clearSelectedUTXOs.mockClear();
    await open([]);
    // false: the link was stopped.
    return fireEvent.click(screen.getByText('Send'));
  };
  afterEach(() => {
    mockHasNativeCoin = true;
  });

  it('opens the form', async () => {
    expect(await press(true)).toBe(true);
    expect(clearSelectedUTXOs).toHaveBeenCalledTimes(1);
    expect(showToast).not.toHaveBeenCalled();
  });

  it('says which coin is missing for the fee', async () => {
    expect(await press(false)).toBe(false);
    expect(showToast.mock.lastCall[0]).toMatchObject({
      title: 'Require Ethereum chain',
      message: 'You need to add Ethereum to send Tether',
    });
  });
});

// The wallet cannot unstake them, so nobody would find them otherwise.
it('says how much is staked', async () => {
  mockMarks = {chain_name: 'polkadot', symbol: 'DOT', stakingBalance: '12.5'};
  await open([]);
  expect(document.body.textContent).toContain('12.5 DOT ');
  cleanup();
  mockMarks = {chain_name: 'polkadot', symbol: 'DOT', stakingBalance: '0.0'};
  await open([]);
  expect(document.body.textContent).not.toMatch(/DOT .*in your total/);
});
