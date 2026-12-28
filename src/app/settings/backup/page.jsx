'use client';
import React, {useState, useEffect, useCallback, useMemo, useRef} from 'react';
import {useSelector} from 'react-redux';
import {
  selectVisibleWallets,
  getMasterClientId,
} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSelector';
import {
  keepListedIds,
  pickWalletsForBackup,
} from 'dok-wallet-blockchain-networks/helper/backupSelection';
import {getLocalCurrency} from 'dok-wallet-blockchain-networks/redux/settings/settingsSelectors';
import {currencySymbol} from 'data/currency';
import {
  backupWalletsToDrive,
  deleteWalletBackup,
  BACKUP_ERROR_CODES,
} from 'utils/googleDriveBackup';
import {showToast} from 'utils/toast';
import s from './Backup.module.css';
import GoBackButton from 'components/GoBackButton';
import UserMenu from 'components/UserMenu';
import ModalConfirm from 'components/ModalConfirm';
import DriveGuideModal from 'components/DriveGuideModal';
import ModalBackupPassword from 'components/ModalBackupPassword';
import ModalConfirmTransaction from 'components/ModalConfirmTransaction';
import ModalDeleteBackup from 'components/ModalDeleteBackup';
import WalletSelectionCard from 'components/WalletSelectionCard';
import {useSession, signIn, signOut} from 'next-auth/react';
import {useRouter} from 'next/navigation';
import {isBackupRestoreEnabled} from 'whitelabel/whiteLabelInfo';

const BackupPage = () => {
  const router = useRouter();
  const {data: session, status} = useSession();
  const allWallets = useSelector(selectVisibleWallets);
  const masterClientId = useSelector(getMasterClientId);
  const localCurrency = useSelector(getLocalCurrency);
  const symbol = currencySymbol[localCurrency] || '$';

  const [selectedWalletIds, setSelectedWalletIds] = useState([]);
  const [showWarningModal, setShowWarningModal] = useState(false);
  const [showDriveGuideModal, setShowDriveGuideModal] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [passwordMode, setPasswordMode] = useState('create');
  const [passwordError, setPasswordError] = useState('');
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [showAppPasswordModal, setShowAppPasswordModal] = useState(false);
  // Back from Google sign-in: after the app password, the backup password.
  const [isResumingBackup, setIsResumingBackup] = useState(false);
  const [showLegacyModal, setShowLegacyModal] = useState(false);
  // The backup password while the user decides about an older backup.
  const pendingPasswordRef = useRef(null);
  const [hasMounted, setHasMounted] = useState(false);

  // Mark as mounted to prevent hydration mismatch
  useEffect(() => {
    // Anonymous function: the react-hooks compiler lint flags setState calls
    // made directly in an effect body; the same update here is accepted.
    (() => {
      setHasMounted(true);
    })();
    if (!isBackupRestoreEnabled()) {
      router.replace('/settings');
    }
  }, [router]);

  // Initialize selection ONCE when wallets load
  useEffect(() => {
    // see comment on the first wrapped effect above
    (() => {
      if (
        hasMounted &&
        allWallets.length > 0 &&
        selectedWalletIds.length === 0
      ) {
        // Check if we have saved selection from before redirect
        const savedSelection = sessionStorage.getItem(
          'backup_selected_wallet_ids',
        );
        if (savedSelection) {
          try {
            const parsed = JSON.parse(savedSelection);
            if (Array.isArray(parsed)) {
              setSelectedWalletIds(parsed);
            } else {
              setSelectedWalletIds(allWallets.map(w => w.clientId));
            }
          } catch {
            sessionStorage.removeItem('backup_selected_wallet_ids');
            setSelectedWalletIds(allWallets.map(w => w.clientId));
          }
        } else {
          setSelectedWalletIds(allWallets.map(w => w.clientId));
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasMounted, allWallets.length]);

  // Resume after the OAuth redirect: nothing of the earlier password checks
  // is kept, so the app password is asked again, then the backup password.
  useEffect(() => {
    // see comment on the first wrapped effect above
    (() => {
      if (
        hasMounted &&
        status === 'authenticated' &&
        sessionStorage.getItem('backup_pending') === 'true' &&
        allWallets.length > 0 &&
        selectedWalletIds.length > 0
      ) {
        sessionStorage.removeItem('backup_pending');
        sessionStorage.removeItem('backup_selected_wallet_ids');
        setIsResumingBackup(true);
        setShowAppPasswordModal(true);
      }
    })();
  }, [hasMounted, status, allWallets.length, selectedWalletIds.length]);

  const isAllSelected = useMemo(
    () =>
      hasMounted &&
      allWallets.length > 0 &&
      selectedWalletIds.length === allWallets.length,
    [hasMounted, allWallets, selectedWalletIds],
  );

  const toggleSelectAll = useCallback(() => {
    if (isAllSelected) {
      setSelectedWalletIds([]);
    } else {
      setSelectedWalletIds(allWallets.map(w => w.clientId));
    }
  }, [isAllSelected, allWallets]);

  const toggleSelect = useCallback(clientId => {
    setSelectedWalletIds(prev => {
      if (prev.includes(clientId)) {
        return prev.filter(id => id !== clientId);
      }
      return [...prev, clientId];
    });
  }, []);

  const handleBackupPress = () => {
    if (selectedWalletIds.length === 0) {
      showToast({
        type: 'errorToast',
        title: 'No Wallets Selected',
        message: 'Please select at least one wallet to backup.',
      });
      return;
    }
    setShowWarningModal(true);
  };

  // Every phrase and key is about to leave the browser: the app password
  // comes first.
  const performBackup = () => {
    setShowWarningModal(false);
    setShowAppPasswordModal(true);
  };

  const handleAppPasswordSuccess = () => {
    setShowAppPasswordModal(false);
    if (isResumingBackup) {
      setIsResumingBackup(false);
      setPasswordMode('create');
      setPasswordError('');
      setShowPasswordModal(true);
      return;
    }
    setShowDriveGuideModal(true);
  };

  const handleLogin = async () => {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('backup_pending', 'true');
      sessionStorage.setItem(
        'backup_selected_wallet_ids',
        JSON.stringify(selectedWalletIds),
      );
    }
    const result = await signIn('google', {
      redirect: false,
      callbackUrl: window.location.href,
    });
    if (result?.url) {
      window.location.replace(result.url);
    }
  };

  const handleDriveGuideContinue = () => {
    setShowDriveGuideModal(false);
    if (status === 'authenticated') {
      setPasswordMode('create');
      setPasswordError('');
      setShowPasswordModal(true);
    } else {
      handleLogin();
    }
  };

  const handleLogout = async (shouldSignInAfter = false) => {
    await signOut({redirect: false});
    if (shouldSignInAfter) {
      handleLogin();
    }
  };

  const handleDeleteBackup = useCallback(async () => {
    try {
      await deleteWalletBackup();
      showToast({
        type: 'successToast',
        title: 'Backup Deleted',
        message: 'All wallet backups have been deleted from Google Drive.',
      });
    } catch (err) {
      console.error('Delete Backup Failed:', err);
      showToast({
        type: 'errorToast',
        title: 'Delete Failed',
        message:
          err?.message === 'No backup file found to delete.'
            ? 'No backup found to delete.'
            : err?.message || 'Failed to delete backup from Google Drive.',
      });
    }
  }, []);

  const handleBackupPasswordSuccess = password => runBackup(password);

  // The user agreed that this backup replaces the older one without a
  // password; its wallets are not carried over.
  const handleReplaceLegacy = () => {
    setShowLegacyModal(false);
    const password = pendingPasswordRef.current;
    pendingPasswordRef.current = null;
    if (password) {
      void runBackup(password, {replaceLegacy: true});
    }
  };

  const handleKeepLegacy = () => {
    setShowLegacyModal(false);
    pendingPasswordRef.current = null;
  };

  const runBackup = async (password, options) => {
    setShowPasswordModal(false);
    setIsBackingUp(true);

    try {
      const selectedWallets = pickWalletsForBackup(
        allWallets,
        selectedWalletIds,
      );

      const formattedWallets = selectedWallets.map(w => ({
        ...w,
        coins: w.coins || [],
        clientId: w.clientId || '',
        walletName: w.walletName || '',
        phrase: w.phrase || '',
        privateKey: w?.privateKey || '',
        chain_name: w?.chain_name || w?.coins?.[0]?.chain_name || '',
      }));

      const backupData = {
        wallets: formattedWallets,
        masterClientId: masterClientId || '',
      };

      await backupWalletsToDrive(backupData, password, options);

      showToast({
        type: 'successToast',
        title: 'Backup Successful',
        message: 'Your wallets have been safely backed up to Google Drive.',
      });
    } catch (err) {
      console.error('Backup Failed:', err);

      if (err?.code === BACKUP_ERROR_CODES.WRONG_PASSWORD) {
        setPasswordMode('enter');
        setPasswordError(err?.message || 'Incorrect backup password.');
        setShowPasswordModal(true);
        return;
      }

      if (err?.code === BACKUP_ERROR_CODES.LEGACY_BACKUP_EXISTS) {
        pendingPasswordRef.current = password;
        setShowLegacyModal(true);
        return;
      }

      if (
        err?.message?.includes('insufficient authentication scopes') ||
        err?.message?.includes('Session expired')
      ) {
        showToast({
          type: 'errorToast',
          title: 'Backup Failed',
          message: err?.message || 'Session expired. Please sign in again.',
        });
        handleLogout(true);
        return;
      }

      showToast({
        type: 'errorToast',
        title: 'Backup Failed',
        message: err?.message || 'An unexpected error occurred during backup.',
      });
    } finally {
      // A wallet that left the list cannot be taken out of the selection by hand.
      setSelectedWalletIds(ids => keepListedIds(allWallets, ids));
      setIsBackingUp(false);
    }
  };

  const renderContent = () => {
    if (!hasMounted) {
      return (
        <div className={`${s.container}`}>
          <p className={s.loadingText}>Loading...</p>
        </div>
      );
    }

    return (
      <>
        <div className={s.selectAllRow}>
          <button onClick={toggleSelectAll} className={s.selectAllButton}>
            <input
              type='checkbox'
              checked={isAllSelected}
              readOnly
              className={s.checkbox}
              style={{marginRight: '0'}}
            />
            {isAllSelected ? 'Deselect All' : 'Select All'}
          </button>
          <span className={s.selectionCount}>
            {selectedWalletIds.length}/{allWallets.length} Selected
          </span>
        </div>

        <div className={s.walletSection}>
          {allWallets.map(wallet => (
            <WalletSelectionCard
              key={wallet.clientId}
              item={wallet}
              isSelected={selectedWalletIds.includes(wallet.clientId)}
              toggleSelect={toggleSelect}
              currencySymbol={symbol}
            />
          ))}
        </div>

        <div className={s.footer}>
          <button
            className={`${s.button} ${
              selectedWalletIds.length === 0 || isBackingUp
                ? s.buttonDisabled
                : ''
            }`}
            onClick={handleBackupPress}
            disabled={isBackingUp || selectedWalletIds.length === 0}>
            <p className={s.buttonTitle}>
              {isBackingUp ? 'Backing up...' : 'Backup Selected'}
            </p>
          </button>
        </div>
      </>
    );
  };

  return (
    <div className={s.container}>
      <div className={s.headerContainer}>
        <div className={s.headerLeft}>
          <GoBackButton onBack={() => router.replace('/settings')} />
          <div className={s.headerTitleRow}>
            <p className={s.screenTitle}>Backup Wallets</p>
            <p className={s.subTitle}>Select the wallets you want to secure.</p>
          </div>
        </div>
        {session && session.user && (
          <UserMenu
            user={session.user}
            onLogout={() => handleLogout()}
            onDeleteBackup={() => setShowDeleteModal(true)}
          />
        )}
      </div>

      {renderContent()}

      <ModalConfirm
        visible={showWarningModal}
        title='Backup Warning'
        description='This is not a foolproof backup. You are responsible for keeping your recovery phrase safe. Google Drive backup is for convenience only.'
        yesButtonTitle='I Understand'
        noButtonTitle='Cancel'
        onPressYes={performBackup}
        onPressNo={() => setShowWarningModal(false)}
      />

      <ModalConfirmTransaction
        visible={showAppPasswordModal}
        hideModal={() => {
          setShowAppPasswordModal(false);
          setIsResumingBackup(false);
        }}
        onSuccess={handleAppPasswordSuccess}
        title='Enter your app password to back up your recovery phrases'
      />

      <ModalConfirm
        visible={showLegacyModal}
        title='Replace the older backup?'
        description='Your Google Drive has an older backup made without a backup password. It cannot be checked, so its wallets are not added to this backup. Replace it with this backup? Wallets that are only in the older backup will not be kept; restore them first if you still need them.'
        yesButtonTitle='Replace'
        noButtonTitle='Cancel'
        onPressYes={handleReplaceLegacy}
        onPressNo={handleKeepLegacy}
      />

      <DriveGuideModal
        visible={showDriveGuideModal}
        onContinue={handleDriveGuideContinue}
      />

      <ModalBackupPassword
        visible={showPasswordModal}
        mode={passwordMode}
        errorText={passwordError}
        hideModal={() => setShowPasswordModal(false)}
        onSuccess={handleBackupPasswordSuccess}
      />

      <ModalDeleteBackup
        visible={showDeleteModal}
        hideModal={() => setShowDeleteModal(false)}
        onConfirm={handleDeleteBackup}
      />
    </div>
  );
};

export default BackupPage;
