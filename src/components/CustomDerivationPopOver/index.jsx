import React, {useCallback, useRef, useState} from 'react';
import s from './CustomDerivationPopOver.module.css';
import ModalConfirmTransaction from 'components/ModalConfirmTransaction';
import {useDispatch, useSelector} from 'react-redux';
import {selectCurrentCoin} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSelector';
import {
  deleteDeriveAddressInCurrentCoin,
  refreshCurrentCoin,
  setSelectedDeriveAddress,
} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';
import {delay} from 'dok-wallet-blockchain-networks/helper';
import {getCopyablePrivateKey} from 'dok-wallet-blockchain-networks/helper/copyablePrivateKey';
import {isListedByWallet} from 'dok-wallet-blockchain-networks/service/bitcoinHdAddress';
import {showToast} from 'utils/toast';
import {reportThunkRejection} from 'utils/thunkErrors';
import DokPopover from 'components/DokPopover';
import {
  copySecret,
  SECRET_COPIED_NOTE,
  SECRET_NOT_COPIED_TOAST,
} from 'utils/copySecret';
import {copyToClipboard} from 'utils/copyToClipboard';

const CustomDerivationPopOver = ({selectedItem}) => {
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const currentCoin = useSelector(selectCurrentCoin);
  const dispatch = useDispatch();
  const isDeleteRef = useRef(false);
  const popoverRef = useRef(null);

  const onSuccessOfPasswordModal = useCallback(() => {
    setShowConfirmModal(false);
    const privateKey = getCopyablePrivateKey(currentCoin, selectedItem);
    if (isDeleteRef?.current) {
      if (currentCoin?.address === selectedItem?.address) {
        showToast({
          type: 'errorToast',
          title: "Can't delete derive address",
          message: "You can't delete the selected derive address",
        });
        return;
      }
      dispatch(
        deleteDeriveAddressInCurrentCoin({address: selectedItem?.address}),
      );
    } else if (!privateKey) {
      // Keys are stripped from memory while locked; never copy "undefined".
      showToast({
        type: 'errorToast',
        title: 'Private key unavailable',
        message: 'Please log in again.',
      });
    } else {
      copySecret(privateKey).then(copied => {
        showToast(
          copied
            ? {
                type: 'successToast',
                title: 'Private Key copied',
                message: SECRET_COPIED_NOTE,
              }
            : SECRET_NOT_COPIED_TOAST,
        );
      });
    }
  }, [currentCoin, dispatch, selectedItem]);

  const onSelectAddress = useCallback(async () => {
    popoverRef.current?.close();
    // Let the close animation finish, then select first and refresh from the
    // store. Refreshing before the selection (it used to run 400 ms later in
    // a setTimeout) snapshotted the native coin on its old address and wrote
    // it back afterwards, silently reverting the selection.
    await delay(400);
    dispatch(
      setSelectedDeriveAddress({
        address: selectedItem?.address,
        chain_name: currentCoin?.chain_name,
      }),
    );
    await dispatch(refreshCurrentCoin({}))
      .unwrap()
      .catch(reportThunkRejection({area: 'coin', op: 'refresh_address'}));
  }, [currentCoin?.chain_name, dispatch, selectedItem?.address]);

  const onPressCopyAddress = useCallback(() => {
    popoverRef.current?.close();
    copyToClipboard(selectedItem?.address);
  }, [selectedItem?.address]);

  const onPressCopyDerivePath = useCallback(() => {
    popoverRef.current?.close();
    copyToClipboard(selectedItem?.derivePath, 'Derive Path copied');
  }, [selectedItem?.derivePath]);

  const onPressCopyPrivateKey = useCallback(() => {
    popoverRef.current?.close();
    isDeleteRef.current = false;
    setShowConfirmModal(true);
  }, []);

  const onPressDelete = useCallback(() => {
    popoverRef.current?.close();
    isDeleteRef.current = true;
    setShowConfirmModal(true);
  }, []);

  const isSelected = currentCoin?.address === selectedItem?.address;

  return (
    <>
      <DokPopover ref={popoverRef}>
        <div style={{display: 'flex', flexDirection: 'column'}}>
          <button className={s.popoverItemView} onClick={onSelectAddress}>
            <p className={s.popoverItemText}>{'Make Default'}</p>
          </button>
          <button className={s.popoverItemView} onClick={onPressCopyAddress}>
            <p className={s.popoverItemText}>{'Copy Address'}</p>
          </button>
          <button className={s.popoverItemView} onClick={onPressCopyDerivePath}>
            <p className={s.popoverItemText}>{'Copy Derive Path'}</p>
          </button>
          <button className={s.popoverItemView} onClick={onPressCopyPrivateKey}>
            <p className={s.popoverItemText}>{'Copy Private Key'}</p>
          </button>
          {!isSelected && !isListedByWallet(currentCoin, selectedItem) && (
            <button
              className={s.popoverItemView}
              style={{backgroundColor: 'red'}}
              onClick={onPressDelete}>
              <p className={s.popoverItemText} style={{color: 'white'}}>
                {'Delete'}
              </p>
            </button>
          )}
        </div>
      </DokPopover>
      <ModalConfirmTransaction
        hideModal={() => {
          setShowConfirmModal(false);
        }}
        visible={showConfirmModal}
        onSuccess={onSuccessOfPasswordModal}
      />
    </>
  );
};

export default CustomDerivationPopOver;
