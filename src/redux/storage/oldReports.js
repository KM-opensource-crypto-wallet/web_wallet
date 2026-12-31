// Earlier versions had error reports (Sentry) and, on some sites, Google
// Analytics. What they kept in the browser stays after an update, and nothing
// else would ever remove it: the user's answer whether reports may be sent, and
// the cookies of Google Analytics.
export const OLD_ANSWER_KEY = 'error_reports';

const ANALYTICS_COOKIE = /^_g(?:a|ac|id|at)(?:_|$)/;

export const removeOldReports = () => {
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
};
