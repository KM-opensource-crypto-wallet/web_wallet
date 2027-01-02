import React, {useState} from 'react';
import {Box, Modal} from '@mui/material';
import {useDispatch, useSelector} from 'react-redux';
import {getMissingAddressesText} from 'dok-wallet-blockchain-networks/helper/restoreResult';
import {
  selectCurrentWalletClientId,
  selectMissingAddresses,
} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSelector';
import {forgetMissingAddresses} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';
import homeStyles from 'components/Home/Home.module.css';
import s from 'components/ModalDelegation/ModalDelegation.module.css';

const style = {
  position: 'absolute',
  top: '50%',
  left: '50%',
  transform: 'translate(-50%, -50%)',
  bgcolor: 'var(--secondaryBackgroundColor)',
  borderRadius: '10px',
  padding: '24px',
  maxWidth: '480px',
  width: '90%',
  maxHeight: '80vh',
  overflowY: 'auto',
};

// Names the addresses of the open wallet that a restore could not bring back.
// Not a toast: it would outlast a wallet that hides itself.
const MissingAddressesNotice = () => {
  const dispatch = useDispatch();
  const clientId = useSelector(selectCurrentWalletClientId);
  const text = getMissingAddressesText(useSelector(selectMissingAddresses));
  const [openedFor, setOpenedFor] = useState(null);

  // A wallet that hid itself and is opened again starts with the closed list.
  if (openedFor && openedFor !== clientId) {
    setOpenedFor(null);
  }
  if (!text) {
    return null;
  }

  const close = () => setOpenedFor(null);
  const forget = () => {
    close();
    dispatch(forgetMissingAddresses({clientId}));
  };

  return (
    <div className={homeStyles.syncView}>
      <div className={homeStyles.syncTitle}>
        Some addresses of this wallet are missing
      </div>
      <button
        className={homeStyles.syncButton}
        onClick={() => setOpenedFor(clientId)}>
        <div className={homeStyles.syncButtonTitle}>View</div>
      </button>
      <Modal open={openedFor === clientId} onClose={close}>
        <Box sx={style}>
          <div className={s.container}>
            <p className={s.title}>Missing addresses</p>
            <p
              className={s.body}
              style={{whiteSpace: 'pre-line', overflowWrap: 'anywhere'}}>
              {text}
            </p>
            <p className={s.body}>
              Press &quot;Done&quot; when you no longer need this list.
            </p>
            <div className={s.actions}>
              <button className={s.primaryBtn} onClick={forget}>
                Done
              </button>
              <button className={s.secondaryBtn} onClick={close}>
                Later
              </button>
            </div>
          </div>
        </Box>
      </Modal>
    </div>
  );
};

export default MissingAddressesNotice;
