/**
 * @jest-environment jsdom
 *
 * Coming back from Google sign-in to finish a backup asks for the app
 * password again before the backup password: the redirect is a new page, and
 * nothing of the earlier check is kept.
 *
 *   npx jest src/app/settings/backup/page.test.jsx
 */
import React from 'react';
import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import {backupWalletsToDrive} from 'utils/googleDriveBackup';
import {showToast} from 'utils/toast';
import BackupPage from './page';

const mockMain = {clientId: 'w1', walletName: 'Main', phrase: 'a b'};
let mockWallets = [mockMain];

jest.mock('react-redux', () => ({
  useSelector: selector => selector(),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    selectVisibleWallets: () => mockWallets,
    getMasterClientId: () => 'm1',
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/settings/settingsSelectors',
  () => ({
    getLocalCurrency: () => 'USD',
  }),
);
jest.mock('utils/googleDriveBackup', () => ({
  backupWalletsToDrive: jest.fn(),
  deleteWalletBackup: jest.fn(),
  BACKUP_ERROR_CODES: {WRONG_PASSWORD: 'wrong', LEGACY_BACKUP_EXISTS: 'legacy'},
}));
jest.mock('utils/toast', () => ({showToast: jest.fn()}));
jest.mock('next-auth/react', () => ({
  useSession: () => ({data: {}, status: 'authenticated'}),
  signIn: jest.fn(),
  signOut: jest.fn(),
}));
jest.mock('next/navigation', () => ({
  useRouter: () => ({replace: jest.fn(), push: jest.fn()}),
}));
jest.mock('whitelabel/whiteLabelInfo', () => ({
  isBackupRestoreEnabled: () => true,
}));
// Each stub shows its name while open.
jest.mock(
  'components/ModalConfirmTransaction',
  () =>
    function AppPassword({visible, onSuccess}) {
      return visible ? <button onClick={onSuccess}>app-password</button> : null;
    },
);
jest.mock(
  'components/ModalBackupPassword',
  () =>
    function BackupPassword({visible, onSuccess}) {
      return visible ? (
        <button onClick={() => onSuccess('drive-pass')}>backup-password</button>
      ) : null;
    },
);
jest.mock('components/ModalConfirm', () => () => null);
jest.mock('components/DriveGuideModal', () => () => null);
jest.mock('components/ModalDeleteBackup', () => () => null);
jest.mock('components/WalletSelectionCard', () => () => null);
jest.mock('components/GoBackButton', () => () => null);
jest.mock('components/UserMenu', () => () => null);

describe('BackupPage after Google sign-in', () => {
  afterEach(() => {
    sessionStorage.clear();
    jest.clearAllMocks();
    mockWallets = [mockMain];
  });

  it('asks for the app password before the backup password', async () => {
    sessionStorage.setItem('backup_pending', 'true');
    render(<BackupPage />);
    const appPassword = await screen.findByText('app-password');
    expect(screen.queryByText('backup-password')).toBeNull();
    fireEvent.click(appPassword);
    expect(await screen.findByText('backup-password')).toBeTruthy();
    expect(screen.queryByText('app-password')).toBeNull();
  });

  const finishBackup = async () => {
    sessionStorage.setItem('backup_pending', 'true');
    sessionStorage.setItem(
      'backup_selected_wallet_ids',
      JSON.stringify(['w1', 'w2']),
    );
    render(<BackupPage />);
    fireEvent.click(await screen.findByText('app-password'));
    fireEvent.click(await screen.findByText('backup-password'));
    await waitFor(() => expect(showToast).toHaveBeenCalled());
    return showToast.mock.calls[0][0];
  };

  it('saves nothing when a chosen wallet is hidden again after the redirect', async () => {
    const {title, message} = await finishBackup();
    expect(title).toBe('Backup Failed');
    expect(message).toContain('nothing was saved');
    expect(backupWalletsToDrive).not.toHaveBeenCalled();
  });

  it('saves every chosen wallet', async () => {
    mockWallets = [mockMain, {clientId: 'w2', walletName: 'B', phrase: 'c d'}];
    const {title} = await finishBackup();
    expect(title).toBe('Backup Successful');
    expect(
      backupWalletsToDrive.mock.calls[0][0].wallets.map(w => w.clientId),
    ).toEqual(['w1', 'w2']);
  });
});
