import React from 'react';
import s from './WalletConnectRequest.module.css';

// The one Confirm button; ✕ in the header rejects.
const ConfirmBar = ({disabled, onConfirm}) => (
  <button
    type='button'
    className={s.confirm}
    disabled={disabled}
    onClick={onConfirm}>
    {'Confirm'}
  </button>
);

export default ConfirmBar;
