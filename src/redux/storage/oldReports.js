// Earlier versions had error reports (Sentry, and Bugfender before it) and, on
// some sites, Google Analytics. What they kept in the browser stays after an
// update, and nothing else would ever remove it: the user's answer whether
// reports may be sent, the notes and the browser id of Bugfender, and the
// cookies of Google Analytics.
import {deleteDatabase, isIndexedDbAvailable} from './idb';

export const OLD_ANSWER_KEY = 'error_reports';

// Bugfender's names all start like this.
const BUGFENDER = /^bf_/;
const removeKeys = storage =>
  Object.keys(storage)
    .filter(key => BUGFENDER.test(key))
    .forEach(key => storage.removeItem(key));

const removeDatabases = async () => {
  if (!isIndexedDbAvailable()) {
    return;
  }
  // Older versions of Firefox cannot list them.
  const listed = (await indexedDB.databases?.().catch(() => [])) ?? [];
  const names = listed.map(({name}) => name).filter(n => BUGFENDER.test(n));
  await Promise.all(
    [...new Set(['bf_sdk', ...names])].map(n => deleteDatabase(n)),
  );
};

const ANALYTICS_COOKIE = /^_g(?:a|ac|id|at)(?:_|$)/;

export const removeOldReports = async () => {
  const names = document.cookie
    .split(';')
    .map(cookie => cookie.split('=')[0].trim())
    .filter(name => ANALYTICS_COOKIE.test(name));
  // Google sets them for the highest domain the browser allows, and a cookie
  // goes only when the same domain is named.
  const parts = window.location.hostname.split('.');
  const domains = parts.map((_, index) => parts.slice(index).join('.'));
  names.forEach(name => {
    ['', ...domains.map(domain => `; domain=${domain}`)].forEach(domain => {
      document.cookie = `${name}=; path=/; max-age=0${domain}`;
    });
  });
  localStorage.removeItem(OLD_ANSWER_KEY);
  removeKeys(localStorage);
  removeKeys(sessionStorage);
  await removeDatabases();
};
