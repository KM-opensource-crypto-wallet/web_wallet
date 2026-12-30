import {allPublicRoutes, publicRoutes} from 'utils/common';
import {stripTrailingSlash} from 'utils/routes';

// One-shot "don't replay the redirectRoute on the next full page load".
//
// Every full load locks (the vault key lives only in memory), so AppRouting
// always sends it to login. The post-login replay of a deep link that turns
// out to be an unknown URL reloads into the 404 page as a new document; with
// this flag set, AppRouting sends that load to login WITHOUT the
// redirectRoute, so the unknown URL is not replayed again in a loop.
const SKIP_LOCK_SCREEN_KEY = 'skip_lock_screen';

const hasSession = () =>
  typeof window !== 'undefined' && typeof sessionStorage !== 'undefined';

// `ttlMs`: clear the flag again if no reload consumed it in time, so a soft
// (client-side) navigation does not leave a stale skip behind for a manual
// reload hours later.
export const skipLockOnNextLoad = ({ttlMs} = {}) => {
  if (!hasSession()) {
    return;
  }
  sessionStorage.setItem(SKIP_LOCK_SCREEN_KEY, 'true');
  if (ttlMs > 0) {
    setTimeout(() => sessionStorage.removeItem(SKIP_LOCK_SCREEN_KEY), ttlMs);
  }
};

export const shouldSkipLockScreen = () =>
  hasSession() && sessionStorage.getItem(SKIP_LOCK_SCREEN_KEY) === 'true';

export const clearSkipLockScreen = () => {
  if (hasSession()) {
    sessionStorage.removeItem(SKIP_LOCK_SCREEN_KEY);
  }
};

// Under /auth, but open only after sign-in: a new wallet needs the vault to
// save its keys, and a phrase may be typed there.
const WALLET_SETUP_PATHS = [
  '/auth/reset-wallet',
  '/auth/create-wallet',
  '/auth/import-wallet',
  '/auth/import-wallet-by-private-key',
];

/**
 * A page that shows wallet data or makes a wallet: anything but the start page,
 * the sign-in pages and the public pages. Such a page is shown only while the
 * vault is unlocked.
 */
export const isProtectedPath = pathname =>
  typeof pathname === 'string' &&
  (WALLET_SETUP_PATHS.includes(stripTrailingSlash(pathname)) ||
    (pathname !== '/' &&
      pathname !== '/auth' &&
      !pathname.startsWith('/auth/') &&
      !publicRoutes.includes(pathname) &&
      !allPublicRoutes.includes(pathname)));

/**
 * Where a locked page goes: the login page, which returns to it afterwards with
 * the same query (resolvePostUnlockRoute).
 */
export const loginPathFor = (pathname, searchParams) => {
  // The page's own redirectRoute would be read first after login.
  const query = new URLSearchParams(searchParams ?? undefined);
  query.delete('redirectRoute');
  const search = query.toString();
  return `/auth/login?${search ? `${search}&` : ''}redirectRoute=${encodeURIComponent(
    pathname,
  )}`;
};
