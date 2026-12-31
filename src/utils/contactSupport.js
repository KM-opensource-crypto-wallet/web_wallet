import {toast} from 'react-toastify';
import {
  getAppName,
  getContactUsEmail,
  isWhiteLabelInfoLoaded,
} from 'whitelabel/whiteLabelInfo';
import {WL_APP_NAME} from 'utils/wlData';

// Mirrors the mobile app's utils/contactSupport.js.
const SUPPORT_TELEGRAM = {
  dokwallet: 'https://t.me/dokwallet',
  kimlwallet: 'https://t.me/kimlwallet',
};

// Telegram is offered only for brands that have a support account, and only
// once the brand is known: before that getAppName() falls back to dokwallet.
export const getSupportTelegramUrl = () =>
  (isWhiteLabelInfoLoaded() && SUPPORT_TELEGRAM[getAppName()]) || '';

export const buildSupportEmailUrl = () =>
  `mailto:${getContactUsEmail()}?subject=${encodeURIComponent(
    `${WL_APP_NAME} support`,
  )}`;

export const openSupportEmail = () => {
  try {
    window.open(buildSupportEmailUrl());
  } catch (e) {
    console.error('error in open emails', e);
    toast.error(`Couldn't open an email client`);
  }
};

export const openSupportTelegram = () => {
  try {
    const url = getSupportTelegramUrl();
    if (url) {
      window.open(url);
    }
  } catch (e) {
    console.error('error in open Telegram', e);
    toast.error(`Couldn't open Telegram`);
  }
};
