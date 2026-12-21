import React from 'react';
import GppMaybeOutlinedIcon from '@mui/icons-material/GppMaybeOutlined';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import s from './WalletConnectRequest.module.css';

// The request's warning: every reason of the reviews, in their words.
const RiskBanner = ({warning}) => {
  if (!warning || warning.level === 'none' || !warning.reasons?.length) {
    return null;
  }
  const danger = warning.level === 'danger';
  const Icon = danger ? GppMaybeOutlinedIcon : WarningAmberIcon;
  return (
    <div className={`${s.banner} ${danger ? s.bannerDanger : s.bannerWarn}`}>
      <Icon sx={{fontSize: 18}} />
      <div className={s.reasons}>
        {warning.reasons.map(reason => (
          <p key={reason}>{reason}</p>
        ))}
      </div>
    </div>
  );
};

export default RiskBanner;
