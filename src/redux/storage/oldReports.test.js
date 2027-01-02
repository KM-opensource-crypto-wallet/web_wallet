/**
 * @jest-environment jsdom
 * @jest-environment-options {"url": "https://app.wallet.example/"}
 *
 * An update removes what the old error reports and Google Analytics kept in the
 * browser, and nothing else.
 *
 *   npx jest src/redux/storage/oldReports.test.js
 */
import 'fake-indexeddb/auto';
import {OLD_ANSWER_KEY, removeOldReports} from './oldReports';

it('removes the old answer and the cookies of Google Analytics only', async () => {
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

  await removeOldReports();

  expect(document.cookie).toBe('locale=en; _gallery=1; my_ga=1');
  expect(localStorage.getItem(OLD_ANSWER_KEY)).toBeNull();
  expect(localStorage.getItem('referral_id')).toBe('abc');
});

it('removes what the logger before that kept, and no database of ours', async () => {
  const openDatabase = name =>
    new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  await Promise.all(['bf_sdk', 'bf_other', 'dokwallet'].map(openDatabase));
  localStorage.setItem('bf_app_id', 'app');
  localStorage.setItem('bf_device_udid', 'id-of-this-browser');
  localStorage.setItem('referral_id', 'abc');
  sessionStorage.setItem('bf_session_uuid', 's');
  sessionStorage.setItem('ours', '1');

  await removeOldReports();

  const names = (await indexedDB.databases()).map(({name}) => name);
  expect(names).toEqual(['dokwallet']);
  expect(Object.keys(localStorage)).toEqual(['referral_id']);
  expect(Object.keys(sessionStorage)).toEqual(['ours']);
});

it('does nothing in a browser that never had them', async () => {
  localStorage.clear();
  sessionStorage.clear();
  await expect(removeOldReports()).resolves.toBeUndefined();
});

it('also removes the rest where databases cannot be listed', async () => {
  const {databases} = indexedDB;
  indexedDB.databases = undefined;
  localStorage.setItem('bf_app_id', 'app');
  await removeOldReports();
  indexedDB.databases = databases;
  expect(localStorage).toHaveLength(0);
});
