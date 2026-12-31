/**
 * @jest-environment jsdom
 *
 * What the restore page says about a backup.
 *
 *   npx jest src/app/settings/restore/page.test.jsx
 */
import React from 'react';
import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import {createWalletsBatch} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';
import {showToast} from 'utils/toast';
import RestorePage from './page';

const mockSession = {data: {}, status: 'authenticated'};
const mockResult = {current: null};
const mockRouter = {replace: jest.fn(), push: jest.fn()};
const mockStore = {getState: () => undefined};
let mockExisting = [];
let mockBackup;
const BACKUP = {
  wallets: [
    {clientId: 'w1', walletName: 'One', phrase: 'a'},
    {clientId: 'w2', walletName: 'Two', phrase: 'b'},
  ],
};

jest.mock('react-redux', () => ({
  useDispatch: () => () => ({unwrap: async () => mockResult.current}),
  useSelector: selector => selector(),
  useStore: () => mockStore,
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({selectAllWallets: () => mockExisting}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/settings/settingsSelectors',
  () => ({getLocalCurrency: () => 'EUR'}),
);
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => ({
  createWalletsBatch: jest.fn(),
}));
jest.mock('utils/googleDriveBackup', () => ({
  // An older backup, without a backup password.
  fetchEncryptedBackup: async () => ({encryptedData: 'x', isLegacy: true}),
  decryptBackup: async () => mockBackup,
  deleteWalletBackup: jest.fn(),
  BACKUP_ERROR_CODES: {
    PASSWORD_REQUIRED: 'required',
    WRONG_PASSWORD: 'wrong',
  },
}));
jest.mock('utils/toast', () => ({showToast: jest.fn()}));
jest.mock('next-auth/react', () => ({
  useSession: () => mockSession,
  signIn: jest.fn(),
  signOut: jest.fn(),
}));
jest.mock('next/navigation', () => ({useRouter: () => mockRouter}));
jest.mock('whitelabel/whiteLabelInfo', () => ({
  isBackupRestoreEnabled: () => true,
}));
jest.mock(
  'components/ModalConfirm',
  () =>
    function OlderBackup({visible, onPressYes, onPressNo}) {
      return visible ? (
        <>
          <button onClick={onPressYes}>open-older</button>
          <button onClick={onPressNo}>leave-older</button>
        </>
      ) : null;
    },
);
jest.mock(
  'components/WalletSelectionCard',
  () =>
    function Card({item, currencySymbol, isRestored}) {
      return (
        <p>
          {`${item.walletName} ${currencySymbol}${isRestored ? ' here' : ''}`}
        </p>
      );
    },
);
jest.mock('components/ModalBackupPassword', () => () => null);
jest.mock('components/DriveGuideModal', () => () => null);
jest.mock('components/ModalDeleteBackup', () => () => null);
jest.mock('components/GoBackButton', () => () => null);
jest.mock('components/UserMenu', () => () => null);

beforeEach(() => {
  jest.clearAllMocks();
  mockExisting = [];
  mockBackup = BACKUP;
});

const restore = async result => {
  mockResult.current = result;
  render(<RestorePage />);
  fireEvent.click(await screen.findByText('open-older'));
  // Amounts are in the currency of the user.
  await screen.findByText('Two €');
  fireEvent.click(screen.getByText('Restore Selected'));
  await waitFor(() => expect(showToast).toHaveBeenCalled());
  return showToast.mock.calls[0][0];
};

it('says how many wallets and coins did not come back', async () => {
  const toast = await restore({
    newWallets: [{}],
    failedWallets: [{}],
    skippedCoins: 3,
  });
  expect(toast.type).toBe('warningToast');
  expect(toast.message).toContain('Restored 1 of 2 wallets.');
  expect(toast.message).toContain('3 coins could not be added');
  expect(mockRouter.push).toHaveBeenCalledWith('/settings');
});

it('stays on the page when nothing came back', async () => {
  const toast = await restore({newWallets: [], failedWallets: [{}, {}]});
  expect(toast.type).toBe('errorToast');
  expect(mockRouter.push).not.toHaveBeenCalled();
});

it('an older backup that is left alone is not called "no backup"', async () => {
  render(<RestorePage />);
  fireEvent.click(await screen.findByText('leave-older'));
  expect(
    await screen.findByText('The older backup was not opened.'),
  ).toBeTruthy();
  expect(screen.queryByText('No backups found in your Drive.')).toBeNull();
});

it('of two wallets with one id, restores the one that is not here', async () => {
  const [one, two] = BACKUP.wallets;
  // The empty entry is left out.
  mockBackup = {wallets: [null, one, {...two, clientId: 'w1'}]};
  mockExisting = [one];
  await restore({newWallets: [{}]});
  expect(screen.getByText('One € here')).toBeTruthy();
  expect(
    createWalletsBatch.mock.lastCall[0].map(wallet => wallet.walletName),
  ).toEqual(['Two']);
});
