import React from 'react';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import s from './WalletConnectRequest.module.css';

// Opens the raw view of the request.
const RawTransactionButton = ({onClick}) => (
  <button type='button' className={s.pill} onClick={onClick}>
    {'Raw transaction'}
    <ChevronRightIcon sx={{fontSize: 20}} />
  </button>
);

export default RawTransactionButton;
