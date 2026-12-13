import React from 'react';
import {Box, Modal} from '@mui/material';
import BugReportOutlined from '@mui/icons-material/BugReportOutlined';
import ErrorOutline from '@mui/icons-material/ErrorOutline';
import DescriptionOutlined from '@mui/icons-material/DescriptionOutlined';
import LockOutlined from '@mui/icons-material/LockOutlined';
import HourglassEmptyOutlined from '@mui/icons-material/HourglassEmptyOutlined';
import SettingsOutlined from '@mui/icons-material/SettingsOutlined';
import {modalStyle} from 'components/ModalHideWalletConfirm';
import s from 'components/ModalHideWalletConfirm/ModalHideWalletConfirm.module.css';
import styles from './ModalErrorReporting.module.css';

const POINTS = [
  {
    Icon: ErrorOutline,
    text: 'When the app crashes or something fails, a report goes to Sentry so we can fix it.',
  },
  {
    Icon: DescriptionOutlined,
    text: 'It includes the error, recent app activity, app version, your browser and a random Support ID.',
  },
  {
    Icon: LockOutlined,
    text: 'Your recovery phrase, private keys and password are never sent or shared.',
  },
  {
    Icon: HourglassEmptyOutlined,
    text: "If you turn it off, we can't see your errors, so fixes may take longer and support can't look them up.",
  },
  {Icon: SettingsOutlined, text: 'You can change this anytime in Settings.'},
];

const ModalErrorReporting = ({visible, onChoose}) => (
  <Modal open={visible}>
    <Box
      sx={modalStyle}
      role='dialog'
      aria-modal='true'
      aria-labelledby='error-reporting-title'>
      <div className={s.content}>
        <div className={s.iconBadge}>
          <BugReportOutlined className={s.badgeIcon} />
        </div>
        <p className={s.title} id='error-reporting-title'>
          Send error reports?
        </p>
        <div className={s.bulletList}>
          {POINTS.map(({Icon, text}) => (
            <div className={s.bulletRow} key={text}>
              <Icon className={styles.pointIcon} />
              <p className={s.bulletText}>{text}</p>
            </div>
          ))}
        </div>
      </div>
      <div className={s.btnList}>
        <button className={s.primaryBtn} onClick={() => onChoose(true)}>
          <span className={s.primaryBtnText}>Continue</span>
        </button>
        <button className={s.secondaryBtn} onClick={() => onChoose(false)}>
          <span className={s.secondaryBtnText}>Turn off</span>
        </button>
      </div>
    </Box>
  </Modal>
);

export default ModalErrorReporting;
