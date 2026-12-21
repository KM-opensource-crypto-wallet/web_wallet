import React from 'react';
import s from './WalletConnectRequest.module.css';

// The "I understand" tick a danger request needs before Confirm.
const AcknowledgeRow = ({checked, onToggle}) => (
  <label className={s.ackRow}>
    <input type='checkbox' checked={checked} onChange={onToggle} />
    <span>{'I understand the risk and want to continue'}</span>
  </label>
);

export default AcknowledgeRow;
