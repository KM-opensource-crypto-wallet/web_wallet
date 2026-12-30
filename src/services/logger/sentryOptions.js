// Shared Sentry.init options for the browser, Node and edge runtimes. Pure and
// isomorphic: no `window`, no chain configs (config/config.js would drag
// bitcoinjs/Stellar into the pre-hydration client bundle), no SDK calls.
//
// What never leaves the device: mnemonics, private keys, passwords, request
// bodies/headers. `scrub.js` enforces this in beforeSend / beforeBreadcrumb /
// beforeSendLog, and call sites must still not pass addresses or amounts.
import {scrubObject, scrubString} from './scrub';
import {ignoreErrors} from './ignoreErrors';
import {shouldDropEvent} from './eventFilters';
import {captureCallerStack, isForeignLog} from './logFilters';
import {analyticsPathOf} from 'utils/analyticsPath';

// Support searches for the `tx_hash` of a failed payment.
// `white_label_id` is the brand's public id (a 24-hex id the id scrubber would
// otherwise remove), used to filter events and logs by white label.
export const EVENT_ALLOW_KEYS = ['tx_hash', 'white_label_id'];
// Console breadcrumbs are context for an error, not the log stream; the full
// stream is in Logs. Dropping `log`/`debug` keeps the 50-entry ring useful.
const CONSOLE_BREADCRUMB_LEVELS = new Set([
  'info',
  'warning',
  'error',
  'fatal',
]);

export const isDev = () => process.env.ENV_MODE === 'DEV';

// Events leave the browser only from production builds, unless a developer
// opts in for a local end-to-end check.
export const isSentryEnabled = () =>
  Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN) &&
  (process.env.NODE_ENV === 'production' ||
    process.env.SENTRY_ENABLE_IN_DEV === 'true');

export const environment = () => (isDev() ? 'development' : 'production');

// Same string as `release.name` in next.config.js so all three runtimes agree.
export const releaseName = () =>
  `${process.env.APP_NAME}@${process.env.APP_VERSION}`;

// A page address names the wallet and, in a payment link, receiver and amount.
// Only its route is kept. A script file is no page, also not on our server. The
// SDK writes `app://` for our own site before it asks beforeSend.
const SCRIPT_FILE = /\.[cm]?jsx?$/i;
const routeOf = url => {
  const [, origin = '', path] =
    (typeof url === 'string' &&
      url.match(/^((?:https?|app):\/\/[^/?#]*)?(\/.*)$/is)) ||
    [];
  return !path || SCRIPT_FILE.test(path.split(/[?#]/)[0])
    ? url
    : `${origin}${analyticsPathOf(path)}`;
};

export const beforeSend = event => {
  // Browsers below the bundle's syntax baseline and non-browser runtimes
  // (headless scrapers) cannot run the app; their errors are not ours.
  if (shouldDropEvent(event)) {
    return null;
  }
  if (event.message) {
    event.message = scrubString(event.message);
  }
  // On the server the name of a request: "GET /wallet/…".
  if (typeof event.transaction === 'string') {
    const at = event.transaction.indexOf('/');
    if (at !== -1) {
      event.transaction =
        event.transaction.slice(0, at) + routeOf(event.transaction.slice(at));
    }
  }
  if (event.exception?.values) {
    event.exception.values.forEach(exception => {
      if (exception.value) {
        exception.value = scrubString(exception.value);
      }
      // A script inside of the page has the page's address as its file name.
      exception.stacktrace?.frames?.forEach(frame => {
        frame.filename = routeOf(frame.filename);
        frame.abs_path = routeOf(frame.abs_path);
      });
    });
  }
  if (event.extra) {
    event.extra = scrubObject(event.extra, {allowKeys: EVENT_ALLOW_KEYS});
  }
  if (event.tags) {
    event.tags = scrubObject(event.tags, {allowKeys: EVENT_ALLOW_KEYS});
  }
  if (event.user) {
    event.user = event.user.id ? {id: event.user.id} : undefined;
  }
  // URL, headers, cookies: the host is already a tag and the rest is PII.
  delete event.request;
  // The same address in the report of a server error; the pattern of the
  // route stays in `router_path`.
  delete event.contexts?.nextjs?.request_path;
  return event;
};

// Console output from scripts injected into the page (extensions, in-app
// browsers). Both hooks run synchronously inside the console call, so the
// caller's stack is still live; only browsers have such scripts.
const isForeignConsoleOutput = message =>
  isForeignLog(
    message,
    typeof window !== 'undefined' ? captureCallerStack() : null,
  );

export const beforeBreadcrumb = breadcrumb => {
  if (breadcrumb.category === 'console') {
    if (
      !CONSOLE_BREADCRUMB_LEVELS.has(breadcrumb.level) ||
      isForeignConsoleOutput(breadcrumb.message)
    ) {
      return null;
    }
  }
  if (breadcrumb.message) {
    breadcrumb.message = scrubString(breadcrumb.message);
  }
  if (breadcrumb.category === 'navigation' && breadcrumb.data) {
    const {from, to} = breadcrumb.data;
    breadcrumb.data = {
      ...breadcrumb.data,
      from: routeOf(from),
      to: routeOf(to),
    };
  }
  if (breadcrumb.data) {
    breadcrumb.data = scrubObject(breadcrumb.data, {
      allowKeys: EVENT_ALLOW_KEYS,
    });
  }
  return breadcrumb;
};

export const beforeSendLog = log => {
  if (isForeignConsoleOutput(log.message)) {
    return null;
  }
  if (log.message) {
    log.message = scrubString(log.message);
  }
  if (log.attributes) {
    log.attributes = scrubObject(log.attributes, {allowKeys: EVENT_ALLOW_KEYS});
  }
  return log;
};

export const baseOptions = () => ({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  enabled: isSentryEnabled(),
  // SDK internals (envelope sends, dropped events) in the console; dev only.
  debug: isDev() && process.env.SENTRY_DEBUG === 'true',
  environment: environment(),
  release: releaseName(),
  enableLogs: true,
  // Errors + logs + breadcrumbs only. No tracing, profiling or replay.
  tracesSampleRate: 0,
  maxBreadcrumbs: 50,
  sendDefaultPii: false,
  ignoreErrors,
  beforeSend,
  beforeBreadcrumb,
  beforeSendLog,
});
