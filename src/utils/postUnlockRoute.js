import {
  hasVisibleWallet,
  selectCurrentWalletClientId,
} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSelector';
import {
  getSellCryptoRequestDetails,
  getSellCryptoTransferDetails,
} from 'dok-wallet-blockchain-networks/redux/sellCrypto/sellCryptoSelectors';
import {stripTrailingSlash, walletRoutes} from 'utils/routes';

export const RESET_WALLET_ROUTE = '/auth/reset-wallet';

// A redirectRoute is only ever a path on this origin (AppRouting writes the
// current pathname), but the query string is attacker-controllable: an
// absolute, protocol-relative (`//host`) or `javascript:` value would turn the
// login into an open redirect. Anything that does not resolve to this origin
// is ignored, and so is a path that resolves to `//…` (`/.//host`,
// `/a/..//host`): callers push the path alone, which the browser then reads
// as protocol-relative, i.e. another host.
export const sameOriginUrl = raw => {
  const origin = typeof window === 'undefined' ? null : window.location?.origin;
  if (!raw || !origin) {
    return null;
  }
  try {
    const url = new URL(raw, origin);
    if (url.origin !== origin || url.pathname.startsWith('//')) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
};

// Pages that show a payment made on the page before. A lock and a reload both
// drop it (with the copy of the paying wallet in it), so the way back goes to
// that page. Except for a sale: its order is made at the provider and waits for
// the coins, so its confirm page is filled in again (Login).
const SALE_PAGE = /\/sell-crypto\/confirm$/;
const PAYMENT_PAGES = [
  [/\/swap\/confirm$/, '/swap'],
  [SALE_PAGE, '/sell-crypto'],
  [/\/home\/confirm-batch$/, '/home'],
  [/\/confirm-staking$/, '/staking-list'],
  [/\/send-funds\/transfer$/, '/send-funds'],
  [/\/transactions\/update-transaction$/, '/transactions'],
];
const isWaitingSale = (state, pathname) =>
  SALE_PAGE.test(stripTrailingSlash(pathname)) &&
  !!getSellCryptoTransferDetails(state)?.depositAddress &&
  !!getSellCryptoRequestDetails(state)?.selectedFromWallet;
const withoutPaymentPage = pathname => {
  const path = stripTrailingSlash(pathname);
  const page = PAYMENT_PAGES.find(([ending]) => ending.test(path));
  return page ? path.replace(page[0], page[1]) : pathname;
};

/**
 * Where Login goes once the vault is unlocked.
 *
 * `state` must be read from the store AFTER `unlockWithPassword` resolved.
 * The sealed wallets slice only rehydrates during that unlock, so selector
 * values captured at render time (before the click) always say "no wallets"
 * on a fresh page load and would send an existing account to reset-wallet.
 *
 * Someone who has hidden wallets only creates or imports one first, too: the
 * home page would open a hidden one.
 */
export const resolvePostUnlockRoute = (state, searchParams) => {
  if (!hasVisibleWallet(state)) {
    return {route: RESET_WALLET_ROUTE, hasWallet: false, replayed: false};
  }
  // Re-serialised, never interpolated: the values are decoded, so a `&`, `=`
  // or `#` inside one would otherwise split it into new params.
  const forwarded = new URLSearchParams(searchParams ?? undefined);
  forwarded.delete('redirectRoute');
  const redirectUrl = sameOriginUrl(searchParams?.get('redirectRoute'));
  if (redirectUrl) {
    forwarded.forEach((value, key) =>
      redirectUrl.searchParams.append(key, value),
    );
    const resumesSale = isWaitingSale(state, redirectUrl.pathname);
    const pathname = resumesSale
      ? redirectUrl.pathname
      : withoutPaymentPage(redirectUrl.pathname);
    return {
      route: `${pathname}${redirectUrl.search}${redirectUrl.hash}`,
      hasWallet: true,
      replayed: true,
      resumesSale,
    };
  }
  const base = walletRoutes.home(selectCurrentWalletClientId(state));
  const searchParamsString = forwarded.toString();
  return {
    route: searchParamsString ? `${base}?${searchParamsString}` : base,
    hasWallet: true,
    replayed: false,
  };
};
