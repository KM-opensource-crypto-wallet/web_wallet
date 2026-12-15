import React from 'react';
import CloseIcon from '@mui/icons-material/Close';
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import s from './WalletConnectRequest.module.css';

/**
 * ✕ (rejects the request), the title, and ⚙ for Advanced only when
 * `onAdvanced` is given.
 */
const RequestHeader = ({title, onClose, onAdvanced}) => (
  <div className={s.header}>
    <button
      type='button'
      className={s.headerButton}
      onClick={onClose}
      aria-label='Reject'>
      <CloseIcon />
    </button>
    <p className={s.headerTitle}>{title}</p>
    {onAdvanced ? (
      <button
        type='button'
        className={s.headerButton}
        onClick={onAdvanced}
        aria-label='Advanced'>
        <SettingsOutlinedIcon />
      </button>
    ) : (
      <span className={s.headerButton} />
    )}
  </div>
);

export default RequestHeader;
