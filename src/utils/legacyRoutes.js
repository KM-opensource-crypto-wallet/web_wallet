import {findCoinsByCurrency, getCoinSlug} from 'utils/common';
import {coinRoutes, stripTrailingSlash, walletRoutes} from 'utils/routes';
import {
  hasConflictingPaymentFields,
  isCoinOfLink,
  isSameSlug,
  OTHER_TOKEN_TOAST,
  PAYMENT_LINK_CONFLICT_TOAST,
  UNCLEAR_COIN_TOAST,
} from 'dok-wallet-blockchain-networks/helper/paymentLinkFields';

// Maps every pre-/wallet/{clientId} URL (and the wallet-agnostic payment link)
// onto its current equivalent. Pure: the caller supplies the active wallet and
// coin, and performs the navigation.
//
// Returns {path, query, toast?, toastTitle?} or null when the pathname is not a legacy
// route at all.

export const CURRENCY_NOT_FOUND_TOAST =
  'Currency not found in the selected wallet';

// /home/send/<leaf> pages that live under the coin slug.
const SEND_LEAF_ROUTES = {
  'send-funds': coinRoutes.sendFunds,
  'send-funds/transfer': coinRoutes.transfer,
  'receive-funds': coinRoutes.receiveFunds,
  'select-UTXOs': coinRoutes.selectUtxos,
  'custom-derivation': coinRoutes.customDerivation,
};

// /home/<segment> pages that live under the coin slug. Any trailing path
// (transactions/<txHash>, transactions/update-transaction) is kept.
const COIN_SCOPED_HOME_SEGMENTS = [
  'transactions',
  'staking-list',
  'create-staking',
  'vote-staking',
  'withdraw-staking',
  'confirm-staking',
];

// /home/<segment> pages that stay wallet-scoped (no coin in the path).
const WALLET_SCOPED_HOME_SEGMENTS = ['coin-sync', 'confirm-batch'];

// First path segment allowed after /home/send/<slug>/ in the new shape.
const COIN_PAGE_SEGMENTS = new Set([
  ...COIN_SCOPED_HOME_SEGMENTS,
  ...Object.keys(SEND_LEAF_ROUTES).map(leaf => leaf.split('/')[0]),
]);

// Features retired on web; bookmarks land on the wallet Home.
const RETIRED_ROUTES = ['/chats'];

// Flat top-level routes that moved 1:1 under /wallet/{clientId}.
const WALLET_SCOPED_PREFIXES = [
  '/buy-crypto',
  '/sell-crypto',
  '/swap',
  '/manage-coins',
  '/wallet-connect',
  '/receive-payment-url',
  '/verify/verify-create',
  '/verify/verify-screen',
  '/wallets/hide-wallet',
];

const cleanQuery = (searchParams, dropKeys = []) => {
  const params = new URLSearchParams();
  searchParams?.forEach((value, key) => {
    // The login replay appends a trailing '&', which yields an empty key.
    if (key && !dropKeys.includes(key)) {
      params.append(key, value);
    }
  });
  return params.toString();
};

const joinRest = (base, rest) =>
  rest.length ? `${base}/${rest.join('/')}` : base;

// The one coin a payment link asks for, or the reason why there is none.
const findLinkCoin = (coins, contract) => {
  if (!coins.length) {
    return {toast: CURRENCY_NOT_FOUND_TOAST};
  }
  const asked = coins.filter(coin => isCoinOfLink(coin, contract));
  const refusal =
    (!asked.length && OTHER_TOKEN_TOAST) ||
    (asked.length > 1 && UNCLEAR_COIN_TOAST);
  return refusal
    ? {toast: refusal.message, toastTitle: refusal.title}
    : {coin: asked[0], hasTwin: coins.length > 1};
};

const resolveHome = ({
  segments,
  searchParams,
  clientId,
  coins,
  currentCoinSlug,
}) => {
  const query = cleanQuery(searchParams);
  const [first, ...rest] = segments;
  const home = {path: walletRoutes.home(clientId), query};

  if (!first) {
    return home;
  }

  if (first === 'send') {
    if (rest.length === 0) {
      return currentCoinSlug
        ? {path: coinRoutes.send(clientId, currentCoinSlug), query}
        : home;
    }

    const leaf = rest.join('/');
    const currency = searchParams?.get('currency');
    const contract = searchParams?.get('contract');
    if (leaf === 'send-funds' && (currency || searchParams?.get('address'))) {
      // Two currencies (or addresses, amounts): the coin is not clear.
      if (hasConflictingPaymentFields(searchParams.toString())) {
        return {
          path: walletRoutes.home(clientId),
          toast: PAYMENT_LINK_CONFLICT_TOAST.message,
          toastTitle: PAYMENT_LINK_CONFLICT_TOAST.title,
        };
      }
      // Without a coin it could be any of them, not the one opened last.
      const {coin, hasTwin, ...refusal} = findLinkCoin(
        currency ? findCoinsByCurrency(coins, currency) : (coins ?? []),
        contract,
      );
      return coin
        ? {
            path: coinRoutes.sendFunds(clientId, getCoinSlug(coin)),
            query: cleanQuery(searchParams, ['currency']),
            // Two coins with this name in the address: the page takes the
            // one that is open.
            ...(hasTwin ? {openCoin: coin} : {}),
          }
        : {path: walletRoutes.home(clientId), ...refusal};
    }

    if (SEND_LEAF_ROUTES[leaf]) {
      return currentCoinSlug
        ? {path: SEND_LEAF_ROUTES[leaf](clientId, currentCoinSlug), query}
        : home;
    }

    // New wallet-agnostic shape: /home/send/<slug>/<rest>. An unknown page
    // under the slug would 404, so it falls back to the coin's Send screen.
    const [slug, ...slugRest] = rest;
    // The coin guard layout would bounce an unknown slug to Home silently.
    // Payment links land here, so say why - same as the `currency=` branch.
    const isPayment = slugRest[0] === 'send-funds';
    let openCoin;
    if (coins?.length) {
      const named = coins.filter(coin => isSameSlug(getCoinSlug(coin), slug));
      // Any of two coins with this name opens one of the other pages.
      const {coin, hasTwin, ...refusal} = isPayment
        ? findLinkCoin(
            // A link can also name another coin in its fields.
            currency ? findCoinsByCurrency(named, currency) : named,
            contract,
          )
        : findLinkCoin(named.slice(0, 1));
      if (!coin) {
        return {path: walletRoutes.home(clientId), ...refusal};
      }
      openCoin = hasTwin ? coin : undefined;
    }
    const knownRest = !slugRest.length || COIN_PAGE_SEGMENTS.has(slugRest[0]);
    return {
      path: joinRest(
        coinRoutes.send(clientId, slug),
        knownRest ? slugRest : [],
      ),
      query,
      ...(openCoin ? {openCoin} : {}),
    };
  }

  if (COIN_SCOPED_HOME_SEGMENTS.includes(first)) {
    if (!currentCoinSlug) {
      return home;
    }
    return {
      path: joinRest(
        `${coinRoutes.send(clientId, currentCoinSlug)}/${first}`,
        rest,
      ),
      query,
    };
  }

  if (WALLET_SCOPED_HOME_SEGMENTS.includes(first)) {
    return {
      path: joinRest(`${walletRoutes.home(clientId)}/${first}`, rest),
      query,
    };
  }

  // Anything else never existed under /home; forwarding it would 404 and
  // bounce through login forever, so land on Home instead.
  return home;
};

export const resolveLegacyRoute = ({
  pathname,
  searchParams,
  clientId,
  coins,
  currentCoinSlug,
}) => {
  const path = stripTrailingSlash(pathname);
  if (!path || !clientId) {
    return null;
  }

  // The payment link is namespaced under /wallet but carries no wallet id, so
  // /wallet/home/... is the same wallet-agnostic shape as /home/... .
  const walletAgnostic =
    path === '/wallet/home' || path.startsWith('/wallet/home/')
      ? path.slice('/wallet'.length)
      : path;

  if (walletAgnostic === '/home' || walletAgnostic.startsWith('/home/')) {
    const segments = walletAgnostic.split('/').slice(2).filter(Boolean);
    return resolveHome({
      segments,
      searchParams,
      clientId,
      coins,
      currentCoinSlug,
    });
  }

  const isRetired = RETIRED_ROUTES.some(
    prefix => path === prefix || path.startsWith(`${prefix}/`),
  );
  if (isRetired) {
    return {path: walletRoutes.home(clientId), query: cleanQuery(searchParams)};
  }

  const isWalletScoped = WALLET_SCOPED_PREFIXES.some(
    prefix => path === prefix || path.startsWith(`${prefix}/`),
  );
  if (isWalletScoped) {
    return {
      path: `/wallet/${clientId}${path}`,
      query: cleanQuery(searchParams),
    };
  }

  return null;
};
