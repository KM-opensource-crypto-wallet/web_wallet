import React from 'react';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import {copyToClipboard} from 'utils/copyToClipboard';
import s from './WalletConnectRequest.module.css';

// The exact request, as text, with Copy. Shown in place of the request
// screen; back returns to it.
const RawTransactionView = ({raw, onBack}) => (
  <>
    <div className={s.header}>
      <button
        type='button'
        className={s.headerButton}
        onClick={onBack}
        aria-label='Back'>
        <ChevronLeftIcon />
      </button>
      <p className={s.headerTitle}>{'Raw transaction'}</p>
      <span className={s.headerButton} />
    </div>
    <pre className={s.raw}>{String(raw ?? '')}</pre>
    <button
      type='button'
      className={s.copyButton}
      onClick={() => copyToClipboard(String(raw ?? ''), 'Copied to clipboard')}>
      <ContentCopyIcon sx={{fontSize: 18}} />
      {'Copy'}
    </button>
  </>
);

export default RawTransactionView;
