// Notes for developers. The wallet has no error reporting and no analytics:
// nothing written here leaves the browser, and a released version writes
// nothing there. utils/noTracking.test.js fails when a tracking service is
// added.
//
// On our own web server a warning or error is one short line in the server's
// own log. No wallet data is there; addresses and keys would be cut out.
//
// The shared code imports this path too, so the functions are the same as in
// the mobile app's services/logger.

// Next puts these two in at build time, so a released page holds none of it.
const isDev = () => process.env.NODE_ENV === 'development';
const isServer = () => process.env.NEXT_RUNTIME === 'nodejs';

const MAX_LINE = 300;
const shorten = text =>
  text
    .replace(/\s+/g, ' ')
    .replace(/[A-Za-z0-9]{24,}/g, '…')
    .slice(0, MAX_LINE)
    .trim();

const print = (method, ...args) => {
  if (isDev()) {
    console[method](...args.filter(arg => arg !== undefined));
  }
};

const writeToServerLog = (method, text) => {
  if (isServer() && !isDev()) {
    console[method](shorten(text));
  }
};

const noteProblem = method => (event, details) => {
  print(method, `[${method}] ${event}`, details);
  writeToServerLog(
    method,
    `[${method}] ${event} ${details?.message ?? details?.reason ?? ''}`,
  );
};

export const logger = {
  debug: (event, details) => print('log', `[debug] ${event}`, details),
  info: (event, details) => print('log', `[info] ${event}`, details),
  warn: noteProblem('warn'),
  error: noteProblem('error'),
};

/** An error that was handled. `tags` and `extra` say where it happened. */
export const captureError = (error, {tags, extra} = {}) => {
  print('error', '[captureError]', error, tags, extra);
  writeToServerLog(
    'error',
    `[error] ${tags?.area ?? ''} ${tags?.op ?? ''} ${error?.message ?? error}`,
  );
};

/** A step on the way to an error, e.g. a page change. */
export const addBreadcrumb = (category, message, data) =>
  print('log', `[${category}] ${message}`, data);
