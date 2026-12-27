import {walletRoutes} from 'utils/routes';
import {skipLockOnNextLoad} from 'utils/lockScreen';
import React, {
  useState,
  useEffect,
  useContext,
  useLayoutEffect,
  useRef,
} from 'react';
// import {
//   button,
//   View,
//   Text,
//   TouchableWithoutFeedback,
//   Keyboard,
//   SafeAreaView,
//   KeyboardAvoidingView,
//   Platform,
// } from "react-native";
// import { TextInput } from "react-native-paper";
import {Formik} from 'formik';
import * as Yup from 'yup';
import {wallet} from 'data/data';
// import myStyles from "./CreateWalletStyles";
// import { useSelector, shallowEqual } from "react-redux";
// import { isIpad, useFloatingHeight } from "service/dimensions";
// import { ThemeContext } from "../../../../../ThemeContext";
// import ThemedIcon from "components/ThemedIcon";
// import { useDispatch } from "redux/utils/useDispatch";
// import MaterialCommunityIcons from "react-native-vector-icons/MaterialCommunityIcons";
// import ModalDelete from "components/ModalDelete";
import {
  isLastPublicWallet,
  isWalletHiddenAndLocked,
  selectCurrentWalletClientId,
  selectVisibleWalletNames,
  selectAllWallets,
  selectCurrentWallet,
} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSelector';
import {
  createWallet,
  deleteWallet,
  refreshCoins,
  updateWalletName,
} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';
import {
  selectIsSyncing,
  selectSyncingWalletClientId,
  selectSyncingWalletName,
} from 'dok-wallet-blockchain-networks/redux/coinSync/coinSyncSelectors';
import useCoinScanCooldown from 'src/hooks/useCoinScanCooldown';
// import Spinner from "components/Spinner";

import s from './CreateOrUpdateWallet.module.css';
import {usePathname, useRouter, useSearchParams} from 'next/navigation';
import allWallets from 'data/tmpAllWallets';
const icons = require(`assets/images/icons`).default;
import ModalDelete from 'components/ModalDelete';
import {CircularProgress} from '@mui/material';
import VisibilityOffOutlined from '@mui/icons-material/VisibilityOffOutlined';
import ChevronRight from '@mui/icons-material/ChevronRight';
import Radar from '@mui/icons-material/Radar';
import ScheduleOutlined from '@mui/icons-material/ScheduleOutlined';
import HourglassEmpty from '@mui/icons-material/HourglassEmpty';
import {shallowEqual, useDispatch, useSelector} from 'react-redux';
import {
  getChainName,
  getPhrase,
  getPrivateKey,
} from 'dok-wallet-blockchain-networks/redux/extraData/extraSelectors';
import {toast} from 'react-toastify';
import {showToast} from 'utils/toast';
import GoBackButton from '../GoBackButton';
import {
  setChainName,
  setPhrase,
  setPrivateKey,
} from 'dok-wallet-blockchain-networks/redux/extraData/extraDataSlice';
import {sameOriginUrl} from 'utils/postUnlockRoute';
import {IMPORT_PARAM, withoutImportMark} from 'utils/importLink';

const CreateOrUpdateWallet = () => {
  // const { theme } = useContext(ThemeContext);
  // const styles = myStyles(theme);
  const formikRef = useRef(null);
  const dispatch = useDispatch();
  const searchParams = useSearchParams();
  const walletClientId = searchParams.get('walletClientId');
  const phrase = useSelector(getPhrase);
  const privateKey = useSelector(getPrivateKey);
  const chain_name = useSelector(getChainName);
  const router = useRouter();
  const path = usePathname();

  const currentWallet = useSelector(selectCurrentWallet);
  const currentWalletClientId = useSelector(selectCurrentWalletClientId);
  const allWalletName = useSelector(selectVisibleWalletNames, shallowEqual);
  const allWallets = useSelector(selectAllWallets);
  // The import pages say so in the address. A phrase or key typed there is
  // used for that import only; after a reload it is gone.
  const isImport = searchParams.get(IMPORT_PARAM) === '1';
  const isSecretMissing = isImport && !phrase && !privateKey;
  // An edit link carries a name too, but only for old links: what is shown,
  // renamed and deleted is the wallet its id names. The first wallet is made,
  // never edited, whatever fields the link has.
  const [hadWallets] = useState(allWallets.length > 0);
  const isEditing =
    !isImport &&
    hadWallets &&
    (!!walletClientId || !!searchParams.get('walletName'));
  // The wallet being edited, as opposed to `currentWallet` which is the
  // globally active wallet.
  const editingWallet =
    allWallets.find(item => item?.clientId === walletClientId) || null;
  const walletName = isEditing ? (editingWallet?.walletName ?? '') : null;
  // Whether the user confirmed the phrase of this wallet, or typed it in.
  const isBackedUp = !!editingWallet?.isBackedup;
  // A wallet made from a private key has no phrase to back up.
  const hasPhrase = !editingWallet?.isImportWalletWithPrivateKey;
  // The other wallets' names, captured once at mount (the schema below is
  // rebuilt every render, so this must not be a ref read during render).
  const [finalAllWallets] = useState(() =>
    allWalletName.filter(subItem => subItem !== walletName),
  );

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // const floatingHeight = useFloatingHeight();

  const [wrong, setWrong] = useState(false);
  const isCurrentWallet = walletClientId === currentWalletClientId;

  // A hidden (locked) wallet cannot be edited, backed up or deleted from here:
  // its URL can come back through browser history or a bookmark.
  const isEditingHiddenWallet =
    !!editingWallet && isWalletHiddenAndLocked(editingWallet);

  // Coin scan (1 per 24h per wallet) targets the wallet being edited
  const scanTargetClientId = walletClientId ?? currentWalletClientId;
  const scanWallet = editingWallet ?? currentWallet;
  const {isAvailable: isScanAvailable, remainingLabel: scanRemainingLabel} =
    useCoinScanCooldown(scanWallet?.lastCoinsScanTimestamp);
  const isCoinSyncRunning = useSelector(selectIsSyncing);
  const syncingWalletClientId = useSelector(selectSyncingWalletClientId);
  const syncingWalletName = useSelector(selectSyncingWalletName);
  const isScanningThisWallet =
    isCoinSyncRunning && syncingWalletClientId === scanTargetClientId;
  // Only one scan can run at a time - lock the row while another wallet scans
  const isScanningOtherWallet = isCoinSyncRunning && !isScanningThisWallet;
  const isScanRowEnabled =
    isScanningThisWallet || (isScanAvailable && !isScanningOtherWallet);
  const ScanIcon = isScanningOtherWallet
    ? HourglassEmpty
    : isScanAvailable
      ? Radar
      : ScheduleOutlined;

  useEffect(() => {
    if (!isEditing) {
      let newWalletName = null;
      if (allWallets.length !== 0) {
        // Visible wallets only: a default name never shows how many
        // wallets are hidden.
        let newWalletIndex = allWalletName.length + 1;
        do {
          newWalletName = `Wallet ${newWalletIndex}`;
          newWalletIndex += 1;
        } while (allWalletName.includes(newWalletName) === true);
      }
      setTimeout(() => {
        formikRef.current?.setFieldValue(
          'name',
          newWalletName || 'Main Wallet',
        );
      }, 100);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // An edit link to a wallet that is not there has nothing to edit either.
  const isEditingMissingWallet =
    isEditing && !editingWallet && allWallets.length > 0;
  useEffect(() => {
    if (isEditingHiddenWallet || isEditingMissingWallet) {
      router.replace('/home');
    }
  }, [isEditingHiddenWallet, isEditingMissingWallet, router]);

  // Without this a new, empty wallet would be made in place of the import.
  const isCreated = useRef(false);
  useEffect(() => {
    if (isSecretMissing && !isSubmitting && !isCreated.current) {
      showToast({
        type: 'warningToast',
        title: 'Enter it again',
        message:
          'Your phrase or private key is no longer here, because the page was loaded again or the wallet was locked.',
      });
      router.replace(
        `${path.startsWith('/auth') ? '/auth' : '/wallets'}/import-wallet${withoutImportMark(searchParams)}`,
      );
    }
  }, [isSecretMissing, isSubmitting, path, router, searchParams]);

  // useLayoutEffect(() => {
  //   if (!isCurrentWallet && walletName) {
  //     navigation.setOptions({
  //       headerRight: () => (
  //         <button
  //           className={{ padding: 10, paddingRight: isIpad ? 50 : 10 }}
  //           onPress={() => {
  //             setShowDeleteModal(true);
  //           }}
  //         >
  //           <MaterialCommunityIcons
  //             name="delete"
  //             color={theme.font}
  //             size={24}
  //           />
  //         </button>
  //       ),
  //     });
  //   }
  //   // eslint-disable-next-line react-hooks/exhaustive-deps
  // }, []);

  const validateNewWalletName = value => {
    if (currentWallet?.walletName !== value) {
      // Visible wallets only: the warning must not show that a hidden
      // wallet has this name.
      const wrong = allWallets.some((wallet, index) => {
        if (
          !isWalletHiddenAndLocked(wallet) &&
          wallet?.walletName === value &&
          index !== currentWallet.id
        ) {
          return true;
        }
        return false;
      });
      setWrong(wrong);
    }
  };

  const onPressYes = () => {
    setShowDeleteModal(false);
    if (isLastPublicWallet(allWallets, walletClientId)) {
      showToast({
        type: 'warningToast',
        title: 'Wallet not deleted',
        message:
          'All your other wallets are hidden or have no keys. Create or import another wallet first.',
      });
      return;
    }
    router.push(walletRoutes.home(currentWalletClientId));
    setTimeout(() => {
      if (walletClientId) {
        dispatch(deleteWallet(walletClientId));
      }
    }, 1000);
  };

  const onPressNo = () => {
    setShowDeleteModal(false);
  };

  const handleSubmit = async values => {
    const toastId = toast.loading(
      isEditing ? 'Updating Wallet' : 'Creating Wallet',
      {
        autoClose: false,
      },
    );
    setIsSubmitting(true);
    setTimeout(async () => {
      try {
        if (isEditing) {
          dispatch(
            updateWalletName({
              clientId: walletClientId,
              walletName: values.name,
            }),
          );
          router.back();
          setIsSubmitting(false);
          toast.dismiss(toastId);
          toast.success('Wallet updated successfully');
        } else {
          const created = await dispatch(
            createWallet({
              walletName: values.name || 'Main Wallet',
              ...(isImport ? {phrase, privateKey, chain_name} : {}),
            }),
          ).unwrap();
          isCreated.current = true;
          // The reducer makes the new wallet current, but this closure still
          // holds the previous id; land on the wallet that was just created.
          const newWalletClientId =
            created?.newStoreWallet?.clientId || currentWalletClientId;
          // Only a page of this wallet (sameOriginUrl); anything else lands
          // on the new wallet's home.
          const redirectUrl = sameOriginUrl(searchParams?.get('redirectRoute'));
          const redirectRoute = redirectUrl ? redirectUrl.pathname : null;
          // Every value of the link goes on as it is: one that repeats a
          // field is refused by the page it opens.
          const forwarded = new URLSearchParams(searchParams);
          forwarded.delete('redirectRoute');
          forwarded.delete(IMPORT_PARAM);
          const searchParamsString = forwarded.toString();
          if (redirectRoute) {
            // Same as login: an unknown deep link reloads into the 404 page.
            skipLockOnNextLoad({ttlMs: 10000});
          }
          router.replace(
            redirectRoute
              ? `${redirectRoute}${
                  searchParamsString ? '?' + searchParamsString : ''
                }`
              : `${walletRoutes.home(newWalletClientId)}${
                  searchParamsString ? '?' + searchParamsString : ''
                }`,
          );
          dispatch(refreshCoins());
          setTimeout(() => {
            dispatch(setPhrase(null));
            dispatch(setPrivateKey(null));
            dispatch(setChainName(null));
          }, 500);
          // The button stays off until the next page is there: pressed again
          // it would make a second wallet.
          toast.dismiss(toastId);
          toast.success('Wallet created successfully');
        }
      } catch (e) {
        setIsSubmitting(false);
        toast.dismiss(toastId);
        // Only a text written for the user: other errors are technical.
        toast.error(
          typeof e === 'string'
            ? e
            : e?.userTitle
              ? e.message
              : 'Something went wrong',
        );
        console.error('error in create wallet', e);
      }
    }, 300);
  };

  // const finalAllWallets = { current: allWallets };

  const validationSchema = Yup.object().shape({
    name: Yup.string()
      .required('* Name cannot be empty')
      .notOneOf(finalAllWallets, 'The name of wallet already existed'),
  });

  if (
    isEditingHiddenWallet ||
    isEditingMissingWallet ||
    (isSecretMissing && !isSubmitting)
  ) {
    return null;
  }

  return (
    <div className={s.safeAreaView}>
      <div className={s.container}>
        {!!walletName && <GoBackButton />}
        <div className={s.formInput}>
          <p className={s.brand}>{walletName || ''}</p>
          <Formik
            enableReinitialize={true}
            initialValues={{
              name: walletName || '',
            }}
            innerRef={formikRef}
            validationSchema={validationSchema}
            onSubmit={handleSubmit}>
            {({
              handleChange,
              handleBlur,
              handleSubmit,
              values,
              errors,
              touched,
            }) => (
              <div>
                <div>
                  <div className={s.inputWrtapper}>
                    <input
                      className={s.input}
                      label='Name'
                      style={{
                        borderColor: errors.name ? 'red' : 'var(--gray)',
                      }}
                      name='name'
                      autoFocus={!walletName}
                      onChange={handleChange('name')}
                      onBlur={() => {
                        validateNewWalletName(values.name);
                        handleBlur('currentPassword');
                      }}
                      value={values.name}
                    />
                    {!isCurrentWallet && walletName ? (
                      <span
                        className={s.deleteIcon}
                        onClick={() => setShowDeleteModal(true)}>
                        {icons.delete}
                      </span>
                    ) : null}
                  </div>
                  {errors.name && (
                    <p className={s.textConfirm}>{errors.name}</p>
                  )}

                  {wrong === true && (
                    <p className={s.textWarning}>
                      * Choose a different wallet name
                    </p>
                  )}
                  {walletName && hasPhrase ? (
                    <div>
                      <p className={s.listTitle}>Secret phrase backups</p>
                      {wallet.map((item, index) => (
                        <button
                          className={s.item}
                          key={index}
                          onClick={() => {
                            if (item.title === 'Manual Backup') {
                              router.push(
                                walletRoutes.verifyCreate(walletClientId),
                              );
                              // navigation.push("VerifyLogin");
                            }
                          }}>
                          <div className={s.itemIcon}>{item.icon}</div>

                          <div className={s.itemSection}>
                            <p className={s.itemName}>{item.title}</p>
                            <p
                              className={s.itemText}
                              style={{color: isBackedUp ? 'green' : 'red'}}>
                              {isBackedUp ? 'Active' : 'Not active'}
                            </p>
                          </div>
                        </button>
                      ))}
                      <div className={s.infoContainer}>
                        <div className={s.infoIcon}>
                          {icons.exclamationcircle}
                        </div>
                        <p className={s.info}>
                          We highly recommend completing manual backup options
                          to help prevent the loss your crypto.
                        </p>
                      </div>

                      <button
                        type='button'
                        className={s.item}
                        style={{marginTop: 20}}
                        onClick={() =>
                          router.push(walletRoutes.hideWallet(walletClientId))
                        }>
                        <div className={s.itemIcon}>
                          <VisibilityOffOutlined
                            style={{color: 'var(--font)'}}
                          />
                        </div>
                        <div className={s.itemSection}>
                          <p className={s.itemName}>Hide Wallet</p>
                          <p
                            className={s.itemText}
                            style={{color: 'var(--gray)'}}>
                            {editingWallet?.hideSettings
                              ? 'Hidden'
                              : 'Not hidden'}
                          </p>
                        </div>
                        <div className={s.rowSpacer} />
                        <ChevronRight style={{color: 'var(--font)'}} />
                      </button>

                      <button
                        type='button'
                        className={s.item}
                        style={{opacity: isScanRowEnabled ? 1 : 0.5}}
                        disabled={!isScanRowEnabled}
                        onClick={() =>
                          router.push(walletRoutes.coinSync(scanTargetClientId))
                        }>
                        <div
                          className={`${s.scanIconBubble} ${
                            !isScanRowEnabled ? s.scanIconBubbleDisabled : ''
                          }`}>
                          {isScanningThisWallet ? (
                            <CircularProgress
                              size={20}
                              sx={{color: 'var(--background)'}}
                            />
                          ) : (
                            <ScanIcon
                              style={{
                                color: isScanRowEnabled
                                  ? 'var(--background)'
                                  : 'var(--gray)',
                              }}
                            />
                          )}
                        </div>
                        <div className={s.itemSection}>
                          <p className={s.itemName}>Scan Coins</p>
                          <p
                            className={s.itemText}
                            style={{color: 'var(--gray)'}}>
                            {isScanningThisWallet
                              ? 'Scanning in progress — tap to view'
                              : isScanningOtherWallet
                                ? syncingWalletName
                                  ? `Scanning "${syncingWalletName}"…`
                                  : 'Another wallet is being scanned…'
                                : isScanAvailable
                                  ? 'Discover assets across 200+ coins'
                                  : `Available in ${scanRemainingLabel}`}
                          </p>
                        </div>
                        <div className={s.rowSpacer} />
                        {isScanRowEnabled && (
                          <ChevronRight style={{color: 'var(--font)'}} />
                        )}
                      </button>
                    </div>
                  ) : null}
                </div>
                <button
                  disabled={wrong || isSubmitting}
                  className={s.button}
                  style={{opacity: wrong || isSubmitting ? 0.5 : 1}}
                  onClick={handleSubmit}>
                  <p className={s.buttonTitle}>
                    {walletName ? 'Update Wallet' : 'Create Wallet'}
                  </p>
                </button>
              </div>
            )}
          </Formik>
        </div>
        <ModalDelete
          walletName={walletName}
          onPressYes={onPressYes}
          onPressNo={onPressNo}
          visible={showDeleteModal}
        />
        {/* {isLoading && <Spinner />} */}
      </div>
    </div>
  );
};

export default CreateOrUpdateWallet;
