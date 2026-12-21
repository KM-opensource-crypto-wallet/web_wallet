import React from 'react';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import AdvancedFeesSheet from 'components/AdvancedFeesSheet';
import s from './WalletConnectRequest.module.css';

/**
 * Advanced (fee, nonce, gas limit) shown in place of the request screen,
 * like the raw view. Back discards what was typed; Save keeps it and is
 * disabled while the panel shows an error.
 */
const AdvancedFeesView = ({sheetProps, onSave, onBack}) => (
  <>
    <div className={s.header}>
      <button
        type='button'
        className={s.headerButton}
        onClick={onBack}
        aria-label='Back'>
        <ChevronLeftIcon />
      </button>
      <p className={s.headerTitle}>{'Advanced'}</p>
      <span className={s.headerButton} />
    </div>
    <div className={s.advanced}>
      <AdvancedFeesSheet {...sheetProps} />
    </div>
    <button
      type='button'
      className={s.confirm}
      disabled={!!sheetProps?.customFeesError}
      onClick={onSave}>
      {'Save'}
    </button>
  </>
);

export default AdvancedFeesView;
