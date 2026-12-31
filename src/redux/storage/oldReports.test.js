/**
 * @jest-environment jsdom
 * @jest-environment-options {"url": "https://app.wallet.example/"}
 *
 * An update removes what the old error reports and Google Analytics kept in the
 * browser, and nothing else.
 *
 *   npx jest src/redux/storage/oldReports.test.js
 */
import {OLD_ANSWER_KEY, removeOldReports} from './oldReports';

it('removes the old answer and the cookies of Google Analytics only', () => {
  localStorage.setItem(OLD_ANSWER_KEY, 'on');
  localStorage.setItem('referral_id', 'abc');
  [
    '_ga=GA1.1.1.2; domain=.wallet.example',
    '_ga_ABC123=GS1.1; domain=.wallet.example',
    '_gid=GA1.2; domain=.wallet.example',
    '_gat_UA-1-1=1',
    '_ga_HOST=1',
    'locale=en; domain=.wallet.example',
    '_gallery=1',
    'my_ga=1',
  ].forEach(cookie => {
    document.cookie = `${cookie}; path=/`;
  });
  expect(document.cookie.split(';')).toHaveLength(8);

  removeOldReports();

  expect(document.cookie).toBe('locale=en; _gallery=1; my_ga=1');
  expect(localStorage.getItem(OLD_ANSWER_KEY)).toBeNull();
  expect(localStorage.getItem('referral_id')).toBe('abc');
});

it('does nothing in a browser that never had them', () => {
  localStorage.clear();
  expect(() => removeOldReports()).not.toThrow();
});
