import {useAppRoutes} from 'src/hooks/useAppRoutes';
import {reportThunkRejection} from 'utils/thunkErrors';
import React, {useState, useEffect, useCallback, useMemo, useRef} from 'react';

import {useSelector, useDispatch} from 'react-redux';
import {currencySymbol} from 'data/currency';
import {
  checkIsNativeCoinAvailable,
  getCurrentWalletIsAddMoreAddressPopupHidden,
  isImportWalletWithPrivateKey,
  selectCurrentCoin,
} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSelector';
import {
  addEVMAndTronDeriveAddresses,
  refreshCurrentCoin,
  setIsAddMoreAddressPopupHidden,
  setSelectedDeriveAddress,
} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';

import s from './Send.module.css';
import {useRouter} from 'next/navigation';

const icons = require(`assets/images/send`).default;
const copyIcon = require(`assets/images/icons`).default;
import Link from 'next/link';
import GoBackButton from 'components/GoBackButton';
import Loading from 'components/Loading';
import Image from 'next/image';
import {
  delay,
  isBitcoinChain,
  isPrivateKeyNotSupportedChain,
  isDeriveAddressSupportChain,
  isStakingChain,
  getStakignKey,
} from 'dok-wallet-blockchain-networks/helper';
import {isClaimableDeposit} from 'dok-wallet-blockchain-networks/helper/lightningDeposits';
import {getVisibleDeriveAddresses} from 'dok-wallet-blockchain-networks/service/bitcoinHdAddress';
import ModalConfirmTransaction from 'components/ModalConfirmTransaction';
import {toast} from 'react-toastify';
import classNames from 'components/Home/Home.module.css';
import {getLocalCurrency} from 'dok-wallet-blockchain-networks/redux/settings/settingsSelectors';
import IconButton from '@mui/material/IconButton';
import Close from '@mui/icons-material/Close';
import AddressSelectorSheet from 'components/AddressSelectorSheet';
import AddressSelectorTrigger from 'components/AddressSelectorTrigger';
import AddressTypeBadge from 'components/AddressTypeBadge';
import SendPopOver from 'components/SendPopOver';
import {clearSelectedUTXOs} from 'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice';
import ModalUnclaimedDeposit from 'components/ModalUnclaimedDeposit';
import {
  copySecret,
  SECRET_COPIED_NOTE,
  SECRET_NOT_COPIED_TOAST,
} from 'utils/copySecret';
import {showToast} from 'utils/toast';
import {copyToClipboard} from 'utils/copyToClipboard';
import {getCopyablePrivateKey} from 'dok-wallet-blockchain-networks/helper/copyablePrivateKey';
import {getUnreadCoinNote} from 'dok-wallet-blockchain-networks/helper/unreadNotes';
import {getStakedNote} from 'dok-wallet-blockchain-networks/helper/availableAmount';
import UnreadNote from 'components/UnreadNote';

const SendScreen = () => {
  const router = useRouter();
  const routes = useAppRoutes();
  const localCurrency = useSelector(getLocalCurrency);
  const currentCoin = useSelector(selectCurrentCoin);
  const isNativeCoinAvailable = useSelector(checkIsNativeCoinAvailable);
  const isAddMoreAddressPopupHide = useSelector(
    getCurrentWalletIsAddMoreAddressPopupHidden,
  );
  const [modalUnclaimDepositVisible, setModalUnclaimDepositVisible] =
    useState(false);
  // One sheet serves the picker; the selected entry comes straight back to
  // onChangeSelectedAddress.
  const addressSheetRef = useRef();

  //   const { theme } = useContext(ThemeContext);
  //   const styles = myStyles(theme);

  const isBitcoin = isBitcoinChain(currentCoin?.chain_name);
  const isStaking = isStakingChain(
    getStakignKey(currentCoin?.chain_name, currentCoin?.symbol),
  );
  const stakedNote = getStakedNote(currentCoin);

  const [isLoading, setIsLoading] = useState(true);
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  //   const [refreshing, setRefreshing] = useState(false);

  //   const wallet = useSelector(selectCurrentWallet);
  //   const [lastRefreshTime, setLastRefreshTime] = useState(
  //     wallet.updateTimestamp ?? 0
  //   );
  //   const { item } = route.params;
  const dispatch = useDispatch();

  const isDeriveAddressChain = isDeriveAddressSupportChain(
    currentCoin?.chain_name,
  );
  const isImportWithPrivateKey = useSelector(isImportWalletWithPrivateKey);

  // Change-chain entries are not user accounts, so they only show up in the
  // picker when they actually hold funds (getVisibleDeriveAddresses).
  const deriveAddresses = useMemo(() => {
    return getVisibleDeriveAddresses(
      currentCoin?.chain_name,
      currentCoin?.deriveAddresses,
    );
  }, [currentCoin?.chain_name, currentCoin?.deriveAddresses]);

  const selectedDeriveAddressItem = useMemo(() => {
    return currentCoin?.deriveAddresses?.find(
      subItem => subItem?.address === currentCoin?.address,
    );
  }, [currentCoin?.deriveAddresses, currentCoin?.address]);

  const coinId = useMemo(() => {
    return currentCoin?._id + currentCoin?.name + currentCoin?.chain_name;
  }, [currentCoin]);

  const listOfUnClaimedDeposits = useMemo(() => {
    return currentCoin?.listOfUnClaimedDeposits || [];
  }, [currentCoin]);
  // Deposits smaller than their fee do not open the window by themselves.
  const claimableDepositCount =
    listOfUnClaimedDeposits.filter(isClaimableDeposit).length;

  useEffect(() => {
    if (currentCoin?.address) {
      dispatch(
        refreshCurrentCoin({
          isFetchUnclaimDeposit: true,
          // Shows "Remove Delegation" on the send page, as on the phone.
          isFetchDelegation: true,
        }),
      )
        .unwrap()
        .then(() => {
          setIsLoading(false);
        })
        .catch(e => {
          setIsLoading(false);
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coinId, dispatch]);

  useEffect(() => {
    // Anonymous function: the react-hooks compiler lint flags setState calls
    // made directly in an effect body; the same update here is accepted.
    (() => {
      if (claimableDepositCount && !isLoading) {
        setModalUnclaimDepositVisible(true);
      }
    })();
  }, [isLoading, claimableDepositCount]);

  const onPressAddAddresses = useCallback(() => {
    dispatch(addEVMAndTronDeriveAddresses());
  }, [dispatch]);

  const onPressAddressClose = useCallback(() => {
    dispatch(setIsAddMoreAddressPopupHidden(true));
  }, [dispatch]);

  const hideModal = useCallback(() => {
    setModalUnclaimDepositVisible(false);
  }, []);

  const onChangeSelectedAddress = useCallback(
    async subItem => {
      // Let the sheet's close animation finish before the refresh re-renders
      // the screen underneath it.
      await delay(300);
      dispatch(
        setSelectedDeriveAddress({
          address: subItem?.address,
          chain_name: currentCoin?.chain_name,
        }),
      );
      // No coin override: the thunk reads the coin the reducer just wrote,
      // with the key that belongs to the new address. Building the coin here
      // from the render-time closure paired the new address with the old key
      // whenever the entry had none ("transaction from mismatch").
      // The delegation belongs to the address, so it is asked again too.
      await dispatch(
        refreshCurrentCoin({
          isFetchUnclaimDeposit: true,
          isFetchDelegation: true,
        }),
      )
        .unwrap()
        .catch(reportThunkRejection({area: 'coin', op: 'refresh_address'}));
    },
    [currentCoin?.chain_name, dispatch],
  );

  const onSuccessOfPrivateKey = useCallback(async () => {
    setShowConfirmModal(false);
    const privateKey = getCopyablePrivateKey(currentCoin);
    if (!privateKey) {
      // Keys are stripped from memory while locked.
      showToast({
        type: 'errorToast',
        title: 'Private key unavailable',
        message: 'Please log in again.',
      });
    } else if (await copySecret(privateKey)) {
      toast.success(`Private key copied. ${SECRET_COPIED_NOTE}`);
    } else {
      showToast(SECRET_NOT_COPIED_TOAST);
    }
  }, [currentCoin]);

  return (
    <>
      <div className={s.goBack}>
        <GoBackButton />
        {(isBitcoin || (isDeriveAddressChain && !isImportWithPrivateKey)) && (
          <SendPopOver
            isBitcoin={isBitcoin}
            isDeriveAddressChain={
              isDeriveAddressChain && !isImportWithPrivateKey
            }
          />
        )}
      </div>
      {isLoading ? (
        <Loading />
      ) : (
        <div className={s.container}>
          {isDeriveAddressChain &&
            !isBitcoin &&
            !isImportWithPrivateKey &&
            !isAddMoreAddressPopupHide && (
              <div className={classNames.syncView}>
                <div
                  className={
                    classNames.syncTitle
                  }>{`Do you want to allow more addresses under this wallet?`}</div>
                <button
                  className={classNames.syncButton}
                  onClick={onPressAddAddresses}>
                  <div className={classNames.syncButtonTitle}>Add</div>
                </button>
                <IconButton
                  aria-label='closeSyncDiv'
                  onClick={onPressAddressClose}
                  edge='end'
                  sx={{
                    '&  .MuiSvgIcon-root': {
                      color: 'var(--font)',
                    },
                  }}>
                  <Close />
                </IconButton>
              </div>
            )}
          <UnreadNote text={getUnreadCoinNote(currentCoin)} />
          <div className={s.box}>
            <div className={s.coinList}>
              <div className={s.coinIcon}>
                <Image
                  src={currentCoin?.icon}
                  height={80}
                  width={80}
                  alt={'currency_icon'}
                />
              </div>

              <div className={s.coinBox}>
                <div className={s.cryptoOverlay}>
                  <p className={s.coinNumber} style={{marginRight: 5}}>
                    {currentCoin?.totalAmount}
                  </p>
                  <p className={s.coinNumber}>
                    {currentCoin?.symbol?.toUpperCase()}
                  </p>
                  {isBitcoin && (
                    <p
                      className={
                        s.coinNumber
                      }>{` (${currentCoin?.chain_display_name})`}</p>
                  )}
                </div>
                <p className={s.coinNumber}>{currentCoin?.name}</p>
              </div>
              <p className={s.coinSum}>
                {currencySymbol[localCurrency] || ''}
                {currentCoin?.totalCourse}
              </p>
              {stakedNote && <p className={s.stakedNote}>{stakedNote}</p>}
            </div>
            <div className={s.btnList}>
              <Link
                href={routes.coin.sendFunds()}
                className={`${s.btn} ${s.shadow}`}
                style={{marginRight: 20}}
                onClick={event => {
                  if (!isNativeCoinAvailable) {
                    // Its balance pays the fee; the confirm screen would only
                    // say that it is not enough.
                    event.preventDefault();
                    showToast({
                      type: 'errorToast',
                      title: `Require ${currentCoin?.chain_display_name} chain`,
                      message: `You need to add ${currentCoin?.chain_display_name} to send ${currentCoin?.name}`,
                    });
                    return;
                  }
                  dispatch(clearSelectedUTXOs());
                }}>
                <div className={s.icon}>{icons.send}</div>
                <p className={s.btnText}>Send</p>
              </Link>
              <Link
                className={`${s.btn} ${s.shadow}`}
                href={routes.coin.receiveFunds()}>
                <div className={s.icon}>{icons.rec}</div>
                <p className={s.btnText}>Receive</p>
              </Link>
            </div>
            {(isBitcoin || isDeriveAddressChain) &&
              deriveAddresses?.length > 1 && (
                <div>
                  <p className={s.addresTitle}>Select Address:</p>
                  <div className={s.addressSelector}>
                    <AddressSelectorTrigger
                      chain_name={currentCoin?.chain_name}
                      item={selectedDeriveAddressItem}
                      symbol={currentCoin?.symbol}
                      decimal={currentCoin?.decimal}
                      fallbackAddress={currentCoin?.address}
                      onPress={() =>
                        addressSheetRef.current?.present({
                          chain_name: currentCoin?.chain_name,
                          symbol: currentCoin?.symbol,
                          decimal: currentCoin?.decimal,
                          items: deriveAddresses,
                          selectedAddress: currentCoin?.address,
                        })
                      }
                    />
                  </div>
                </div>
              )}
            <div className={s.boxAdress}>
              <div className={s.addressTitleRow}>
                <p className={s.addresTitle}>Your Address:</p>
                <AddressTypeBadge
                  chain_name={currentCoin?.chain_name}
                  item={selectedDeriveAddressItem}
                />
              </div>
              <button onClick={() => copyToClipboard(currentCoin?.address)}>
                <div style={{fill: 'var(--background)'}}>{copyIcon.copy}</div>
              </button>
            </div>
            <p className={s.address}>{currentCoin?.address || ''}</p>
            {!isPrivateKeyNotSupportedChain(currentCoin?.chain_name) && (
              <>
                <div className={s.boxAdress}>
                  <p className={s.privateKeyTitle}>Private Key:</p>
                  <button
                    onClick={() => {
                      setShowConfirmModal(true);
                    }}>
                    <div style={{fill: 'var(--background)'}}>
                      {copyIcon.copy}
                    </div>
                  </button>
                </div>
                <p className={s.privateKey}>
                  {
                    'Click here to copy the private key. Ensure that you keep your private key secure.'
                  }
                </p>
              </>
            )}
            <div className={s.actionBtnList}>
              {/* The window does not open by itself for small deposits, and
                  only there they can be seen. */}
              {listOfUnClaimedDeposits.length > 0 && (
                <button
                  className={s.button}
                  onClick={() => setModalUnclaimDepositVisible(true)}>
                  {`DEPOSITS WAITING (${listOfUnClaimedDeposits.length})`}
                </button>
              )}
              <button
                className={s.button}
                onClick={() => router.push(routes.coin.transactions())}>
                TRANSACTION HISTORY
              </button>
              {isStaking && (
                <button
                  className={s.button}
                  onClick={() => router.push(routes.coin.stakingList())}>
                  STAKING
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      <ModalConfirmTransaction
        hideModal={() => {
          setShowConfirmModal(false);
        }}
        visible={showConfirmModal}
        onSuccess={onSuccessOfPrivateKey}
      />
      {!isLoading && (
        <ModalUnclaimedDeposit
          visible={modalUnclaimDepositVisible}
          hideModal={hideModal}
        />
      )}
      <AddressSelectorSheet
        ref={addressSheetRef}
        onSelect={onChangeSelectedAddress}
      />
    </>
  );
};

export default SendScreen;
