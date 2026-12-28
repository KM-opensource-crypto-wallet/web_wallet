'use client';
import {walletRoutes} from 'utils/routes';
import React from 'react';
import {useSelector, useDispatch} from 'react-redux';
import {
  getErrorReporting,
  getLocalCurrency,
  getLockTime,
  isWalletReset,
} from 'dok-wallet-blockchain-networks/redux/settings/settingsSelectors';
import {selectCurrentWalletClientId} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSelector';
import {getTutorialVideos} from 'dok-wallet-blockchain-networks/redux/cryptoProviders/cryptoProvidersSelectors';
import {setResetWallet} from 'dok-wallet-blockchain-networks/redux/settings/settingsSlice';
import s from './Settings.module.css';

const icons = require(`assets/images/settings`).default;
import Link from 'next/link';
import {getPrivacyUrl, getTermsUrl} from 'whitelabel/whiteLabelInfo';
import {FormControlLabel, Radio, RadioGroup, Switch} from '@mui/material';
import {BugReportOutlined, Password, Security} from '@mui/icons-material';
import {useLocale, useTranslations} from 'next-intl';
import {setUserLocale} from 'src/utils/updateLocale';
import {isBackupRestoreEnabled} from 'whitelabel/whiteLabelInfo';
import {addBreadcrumb, captureError, logger} from 'services/logger';
import {chooseErrorReporting} from 'services/logger/chooseErrorReporting';
import {showToast} from 'utils/toast';
import {getWebLockTimeLabel} from 'utils/autoLock';

// Debug-only row for verifying the Sentry pipeline end to end (event, log,
// breadcrumb, scrubbing). Hidden in release unless SENTRY_DEV_TOOLS is set.
const SHOW_SENTRY_DEV_TOOLS =
  process.env.ENV_MODE === 'DEV' || process.env.SENTRY_DEV_TOOLS === 'true';

const Settings = ({navigation}) => {
  const dispatch = useDispatch();
  // const [isFingerprintEnabled, setIsFingerprintEnabled] = useState(false);
  const localCurrency = useSelector(getLocalCurrency);
  const lockTimeDisplay = getWebLockTimeLabel(useSelector(getLockTime));
  const rateLimitCheck = useSelector(isWalletReset);
  const tutorialVideos = useSelector(getTutorialVideos);
  const currentWalletClientId = useSelector(selectCurrentWalletClientId);
  // Before a wallet exists (password set, wallets reset or all deleted) the
  // legacy /manage-coins forwarder resolves this once one does, instead of
  // linking at /wallet/undefined/manage-coins.
  const manageCoinsHref = currentWalletClientId
    ? walletRoutes.manageCoins(currentWalletClientId)
    : '/manage-coins';
  const currentLocale = useLocale();
  const t = useTranslations('settings');

  const locales = [
    {
      label: 'English',
      value: 'en',
    },
    {
      label: 'Hebrew',
      value: 'he',
    },
  ];

  const onChangeLocale = async e => {
    try {
      await setUserLocale(e.target.value);
    } catch (e) {
      showToast({type: 'errorToast', title: 'Failed to change language'});
    }
  };
  const onChangeApplyRateLimit = e => {
    const value = e?.target.checked;
    dispatch(setResetWallet(value));
  };

  const errorReports = useSelector(getErrorReporting) === true;

  const onChangeErrorReports = e => {
    dispatch(chooseErrorReporting(e?.target.checked));
  };

  const onPressSentryTest = () => {
    // Everything below must show up redacted in Sentry: the breadcrumb
    // mnemonic, the privateKey attribute, and the phrase/body extras.
    addBreadcrumb(
      'test',
      'abandon ability able about above absent absorb abstract absurd abuse access accident',
    );
    logger.info('sentry.test_log', {
      tx_hash: 'a'.repeat(64),
      privateKey: 'b'.repeat(64),
    });
    captureError(new Error('Sentry test event'), {
      tags: {test: 'true'},
      extra: {
        phrase: 'zoo '.repeat(11) + 'wrong',
        body: {secret: 'should-not-appear'},
        note: 'sent from Settings > Send Sentry test event',
      },
    });
    showToast({
      type: 'successToast',
      title: 'Sentry test sent',
      message: 'Check the dashboard for the event and log',
    });
  };
  return (
    <div className={s.container}>
      <div className={s.list}>
        <p className={s.title}>Account settings</p>
        <Link href='/settings/local-currency' className={s.btn}>
          {icons.localCurrency}
          <div className={s.box}>
            <p className={s.btnTitle}>{t('localCurrency')}</p>
            <p className={s.btnText}>{localCurrency}</p>
          </div>
        </Link>
        <Link href={manageCoinsHref} className={s.btn}>
          {icons.setCurrency}
          <div className={s.box}>
            <p className={s.btnTitle}>{t('coinList')}</p>
            <p className={s.btnText}>Manage your coin list</p>
          </div>
        </Link>
        <Link href='/settings/display-theme' className={s.btn}>
          {icons.setCurrency}
          <div className={s.box}>
            <p className={s.btnTitle}>{t('theme')}</p>
            <p className={s.btnText}>Manage your app theme</p>
          </div>
        </Link>
        <p className={s.title}>Security</p>
        <Link href='/settings/change-password' className={s.btn}>
          <Password />
          <div className={s.box}>
            <p className={s.btnTitle}>{t('changePassword')}</p>
            <p className={s.btnText}>Change or reset your password</p>
          </div>
        </Link>
        <Link href='/settings/autolock' className={s.btn}>
          {icons.change}
          <div className={s.box}>
            <p className={s.btnTitle}>{t('autoLock')}</p>
            <p className={s.btnText}>{lockTimeDisplay}</p>
          </div>
        </Link>
        <Link href='/verify/verify-login' className={s.btn}>
          {icons.showPhrase}

          <div className={s.box}>
            <p className={s.btnTitle}>{t('showSeedPhrase')}</p>
            <p className={s.btnText}>Manage your seed phrase</p>
          </div>
        </Link>
        <p className={s.title}>General</p>
        <div className={s.btn}>
          {icons.changeLanguage}
          <div className={s.box}>
            <p className={s.btnTitle}>Change Language</p>
            <div>
              <RadioGroup value={currentLocale} onChange={onChangeLocale} row>
                {locales.map(locale => (
                  <FormControlLabel
                    key={locale.value}
                    value={locale.value}
                    control={<Radio color='warning' />}
                    label={locale.label}
                  />
                ))}
              </RadioGroup>
            </div>
          </div>
        </div>
        {SHOW_SENTRY_DEV_TOOLS && (
          <div
            role='button'
            tabIndex={0}
            onClick={onPressSentryTest}
            onKeyDown={e => e.key === 'Enter' && onPressSentryTest()}
            className={s.btn}
            style={{cursor: 'pointer'}}>
            {icons.change}
            <div className={s.box}>
              <p className={s.btnTitle}>Send Sentry test event</p>
              <p className={s.btnText}>
                Debug only: verifies error, log and redaction
              </p>
            </div>
          </div>
        )}
        {tutorialVideos?.length > 0 && (
          <Link href='/settings/tutorial-videos' className={s.btn}>
            {icons.tutorialVideos}
            <div className={s.box}>
              <p className={s.btnTitle}>Tutorial Videos</p>
              <p className={s.btnText}>Learn how to use wallet features</p>
            </div>
          </Link>
        )}
        <a
          href={getTermsUrl()}
          target='_blank'
          rel='noopener noreferrer'
          className={s.btn}>
          {icons.mail}
          <div className={s.box}>
            <p className={s.btnTitle}>{t('termsAndConditions')}</p>
          </div>
        </a>
        {/* /////////////////////////////// */}
        <a
          href={getPrivacyUrl()}
          target='_blank'
          rel='noopener noreferrer'
          className={s.btn}>
          {icons.privacy}
          <div className={s.box}>
            <p className={s.btnTitle}>{t('privacyPolicy')}</p>
          </div>
        </a>
        <p className={s.title}>Wallet Settings</p>
        {isBackupRestoreEnabled() && (
          <>
            <Link href='/settings/backup' className={s.btn}>
              {icons.showPhrase}
              <div className={s.box}>
                <p className={s.btnTitle}>Backup Wallets</p>
                <p className={s.btnText}>Backup wallets to Google Drive</p>
              </div>
            </Link>
            <Link href='/settings/restore' className={s.btn}>
              {icons.showPhrase}
              <div className={s.box}>
                <p className={s.btnTitle}>Restore Wallets</p>
                <p className={s.btnText}>Restore wallets from Google Drive</p>
              </div>
            </Link>
          </>
        )}
        <Link href='/settings/custom-rpc' className={s.btn}>
          {icons.link}
          <div className={s.box}>
            <p className={s.btnTitle}>{'Custom RPC'}</p>
            <p className={s.btnText}>{'Add your custom RPC URLs.'}</p>
          </div>
        </Link>
        <Link href='/settings/derive-address' className={s.btn}>
          {icons.setCurrency}
          <div className={s.box}>
            <p className={s.btnTitle}>{'EVM, SOL & TRX addresses'}</p>
            <p className={s.btnText}>
              {'Manage multiple addresses for EVM, SOL and TRX'}
            </p>
          </div>
        </Link>
        <div className={s.btn}>
          <Security />
          <div className={s.box}>
            <div className={s.subBox}>
              <p className={s.btnTitle}>{'Wallet Reset on Failure'}</p>
              <p className={s.btnText}>
                {
                  'The wallet resets automatically after 5 failed password attempts.'
                }
              </p>
            </div>
            <Switch
              checked={rateLimitCheck}
              defaultChecked={rateLimitCheck}
              onChange={onChangeApplyRateLimit}
              color='warning'
            />
          </div>
        </div>
        <div className={s.btn}>
          <BugReportOutlined />
          <div className={s.box}>
            <div className={s.subBox}>
              <p id='error-reports-title' className={s.btnTitle}>
                {'Error Reports'}
              </p>
              <p className={s.btnText}>
                {
                  'Send crash and error reports to Sentry so we can find and fix problems. Where this site uses Google Analytics, this also turns it on; it sees which pages you open.'
                }
              </p>
            </div>
            <Switch
              checked={errorReports}
              onChange={onChangeErrorReports}
              inputProps={{'aria-labelledby': 'error-reports-title'}}
              color='warning'
            />
          </div>
        </div>
        <Link href={'/settings/privacy-mode'} className={s.btn}>
          <Security />
          <div className={s.box}>
            <p className={s.btnTitle}>{'Privacy Mode'}</p>
            <p className={s.btnText}>
              {'Enhance privacy by auto-resetting addresses on app restart'}
            </p>
          </div>
        </Link>
      </div>
      {/* <ModalFingerprint
        visible={showModalVarify}
        hideModal={setShowModalVarify}
        navigation={navigation}
      />
      <ModalFingerprintVerification
        visible={showModalPass}
        hideModal={setShowModalPass}
      /> */}
    </div>
  );
};

export default Settings;
