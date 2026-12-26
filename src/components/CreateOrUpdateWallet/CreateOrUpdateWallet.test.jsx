/**
 * @jest-environment jsdom
 *
 * A payment link opened before there is a wallet goes on to its page once the
 * wallet is created, exactly as it was: a link with two addresses is refused
 * there, so both must arrive.
 *
 *   npx jest src/components/CreateOrUpdateWallet
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {toast} from 'react-toastify';
import CreateOrUpdateWallet from '.';

const mockReplace = jest.fn();
let mockCreateError = null;
let mockLink;
jest.mock('react-redux', () => ({
  useSelector: selector => selector(),
  useDispatch: () => action => ({
    unwrap: async () => {
      if (mockCreateError) {
        throw mockCreateError;
      }
      return action;
    },
  }),
}));
jest.mock('next/navigation', () => ({
  useRouter: () => ({replace: mockReplace, push: jest.fn()}),
  useSearchParams: () => mockLink,
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    isWalletHiddenAndLocked: () => false,
    selectCurrentWalletClientId: () => null,
    selectVisibleWalletNames: () => [],
    selectAllWallets: () => [],
    selectCurrentWallet: () => null,
  }),
);
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => ({
  createWallet: () => ({newStoreWallet: {clientId: 'new'}}),
  refreshCoins: jest.fn(),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/coinSync/coinSyncSelectors',
  () => ({
    selectIsSyncing: () => false,
    selectSyncingWalletClientId: () => null,
    selectSyncingWalletName: () => null,
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/extraData/extraSelectors',
  () => ({
    getChainName: () => null,
    getPhrase: () => 'phrase',
    getPrivateKey: () => null,
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/extraData/extraDataSlice',
  () => ({
    setChainName: jest.fn(),
    setPhrase: jest.fn(),
    setPrivateKey: jest.fn(),
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/settings/settingsSlice',
  () => ({resetPaymentUrl: jest.fn()}),
);
jest.mock('src/hooks/useCoinScanCooldown', () => () => ({}));
jest.mock('utils/postUnlockRoute', () => ({
  sameOriginUrl: route => (route ? new URL(route, 'https://app.test') : null),
}));
jest.mock('utils/lockScreen', () => ({skipLockOnNextLoad: jest.fn()}));
jest.mock('data/data', () => ({wallet: []}));
jest.mock('data/tmpAllWallets', () => []);
jest.mock('assets/images/icons', () => ({__esModule: true, default: {}}));
jest.mock('components/ModalDelete', () => () => null);
jest.mock('components/GoBackButton', () => () => null);
jest.mock('react-toastify', () => ({
  toast: {
    loading: jest.fn(),
    dismiss: jest.fn(),
    success: jest.fn(),
    error: jest.fn(),
  },
}));

beforeEach(() => {
  jest.useFakeTimers();
  mockReplace.mockClear();
});
afterEach(() => jest.useRealTimers());

const pressCreate = async link => {
  mockLink = new URLSearchParams(link);
  render(<CreateOrUpdateWallet />);
  // The default name is filled in after a moment.
  await act(async () => jest.advanceTimersByTimeAsync(200));
  await act(async () => {
    fireEvent.click(screen.getByRole('button', {name: /create|save|next/i}));
  });
  await act(async () => jest.advanceTimersByTimeAsync(1000));
};
const createFrom = async link => {
  await pressCreate(link);
  expect(mockReplace).toHaveBeenCalledTimes(1);
  return new URL(mockReplace.mock.calls[0][0], 'https://app.test');
};

it('passes on both values of a repeated field', async () => {
  const url = await createFrom(
    'redirectRoute=/wallet/x/home&address=0xaaa&address=0xbbb&memo=a%26b',
  );
  expect(url.pathname).toBe('/wallet/x/home');
  expect(url.searchParams.getAll('address')).toEqual(['0xaaa', '0xbbb']);
  expect(url.searchParams.get('memo')).toBe('a&b');
  expect(url.searchParams.has('redirectRoute')).toBe(false);
});

it('adds nothing to the page when the link had no fields', async () => {
  const url = await createFrom('redirectRoute=/wallet/x/home');
  expect(url.search).toBe('');
});

describe('when the wallet cannot be created', () => {
  beforeEach(() => {
    toast.error.mockClear();
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    mockCreateError = null;
    console.error.mockRestore();
  });

  it('shows the reason that is written for the user', async () => {
    mockCreateError = Object.assign(new Error('The network did not answer.'), {
      userTitle: 'Wallet not imported',
    });
    await pressCreate('');
    expect(toast.error).toHaveBeenCalledWith('The network did not answer.');
    expect(mockReplace).not.toHaveBeenCalled();
  });

  // createWallet's own refusals (wallet limit, no answer) are plain texts.
  it('shows a refusal of the wallet list', async () => {
    mockCreateError = 'You have reached the maximum wallet limit';
    await pressCreate('');
    expect(toast.error).toHaveBeenCalledWith(mockCreateError);
  });

  it('keeps a technical text to itself', async () => {
    mockCreateError = new Error('x is undefined');
    await pressCreate('');
    expect(toast.error).toHaveBeenCalledWith('Something went wrong');
  });
});
