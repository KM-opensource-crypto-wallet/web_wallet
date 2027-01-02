/*
 * A released page writes nothing to the console: people send screenshots of it,
 * and other programs of the browser can read it. Next loads this file before
 * the app, so it also covers the libraries. On our own server the log stays,
 * and developer builds print as usual.
 */
const PRINTING = [
  'assert',
  'debug',
  'dir',
  'error',
  'group',
  'groupCollapsed',
  'groupEnd',
  'info',
  'log',
  'table',
  'trace',
  'warn',
];

if (process.env.NODE_ENV !== 'development') {
  PRINTING.forEach(name => {
    console[name] = () => {};
  });
}
