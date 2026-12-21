'use client';

export const getThemeFromLocalStorage = () =>
  typeof window !== 'undefined' && window.localStorage.getItem('theme');
export const setThemeToLocalStorage = value =>
  typeof window !== 'undefined' && window.localStorage.setItem('theme', value);

export const clearWalletConnectStorageCache = async () => {
  try {
    for (const key in localStorage) {
      if (key.startsWith('wc@2')) {
        localStorage.removeItem(key);
      }
    }
  } catch (e) {
    console.error('error in clearWalletConnectStorageCache');
  }
};

// The referral (merchant) id a link brings: a 24-hex database id. The first
// one is kept; a later link does not replace it. "Delete all data" removes it.
const AID_KEY = 'aid';
const isAid = value =>
  typeof value === 'string' && /^[0-9a-f]{24}$/i.test(value);

export const createAIDIfNotExists = aid => {
  if (typeof window === 'undefined' || !isAid(aid)) {
    return;
  }
  if (!isAid(window.localStorage.getItem(AID_KEY))) {
    window.localStorage.setItem(AID_KEY, aid);
  }
};

export const getAIDFromLocalStorage = () => {
  if (typeof window === 'undefined') {
    return null;
  }
  const aid = window.localStorage.getItem(AID_KEY);
  return isAid(aid) ? aid : null;
};

export const clearAIDFromLocalStorage = () => {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(AID_KEY);
  }
};

export const getLastActiveTime = () =>
  typeof window !== 'undefined'
    ? Number(window.localStorage.getItem('last_active_time')) || 0
    : 0;

export const setLastActiveTime = () => {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem('last_active_time', String(Date.now()));
  }
};
