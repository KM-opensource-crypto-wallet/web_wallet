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
import {fireEvent, render, screen} from '@testing-library/react';
import BackupPage from './page';

jest.mock('react-redux', () => ({
  useSelector: selector => selector(),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    selectVisibleWallets: () => [{clientId: 'w1', walletName: 'Main'}],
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
  BACKUP_ERROR_CODES: {},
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
  () => props => (props.visible ? 'backup-password' : null),
);
jest.mock('components/ModalConfirm', () => () => null);
jest.mock('components/DriveGuideModal', () => () => null);
jest.mock('components/ModalDeleteBackup', () => () => null);
jest.mock('components/WalletSelectionCard', () => () => null);
jest.mock('components/GoBackButton', () => () => null);
jest.mock('components/UserMenu', () => () => null);

describe('BackupPage after Google sign-in', () => {
  afterEach(() => sessionStorage.clear());

  it('asks for the app password before the backup password', async () => {
    sessionStorage.setItem('backup_pending', 'true');
    render(<BackupPage />);
    const appPassword = await screen.findByText('app-password');
    expect(screen.queryByText('backup-password')).toBeNull();
    fireEvent.click(appPassword);
    expect(await screen.findByText('backup-password')).toBeTruthy();
    expect(screen.queryByText('app-password')).toBeNull();
  });
});
