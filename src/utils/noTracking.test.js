/**
 * The wallet has no error reporting, no analytics and no usage statistics: what
 * a user does with a wallet stays in the browser. This fails when such a service
 * comes back, also as a part of another package.
 *
 * WalletConnect's statistics: see service/walletconnect.noStatistics.test.js in
 * the shared code.
 *
 *   npx jest src/utils/noTracking.test.js
 */
import fs from 'fs';
import path from 'path';

const read = file => fs.readFileSync(file, 'utf8');

const PACKAGES = [
  '@amplitude/',
  '@bugsnag/',
  '@datadog/',
  '@google-analytics/',
  '@microsoft/applicationinsights',
  '@microsoft/clarity',
  '@mixpanel/',
  '@newrelic/',
  '@openreplay/',
  '@react-native-firebase/analytics',
  '@react-native-firebase/crashlytics',
  '@react-native-firebase/perf',
  '@segment/',
  '@sentry/',
  '@vercel/analytics',
  '@vercel/speed-insights',
  'amplitude-js',
  'expo-analytics',
  'logrocket',
  'mixpanel',
  'newrelic',
  'posthog',
  'react-ga',
  'react-native-adjust',
  'react-native-appsflyer',
  'react-native-branch',
  'react-native-bugfender',
  'react-native-clarity',
  'react-native-device-activity-analytics',
  'react-native-fbsdk',
  'react-native-flurry',
  'react-native-ux-cam',
  'react-native-uxcam',
  'rollbar',
];
const HOSTS =
  /sentry\.io|google-analytics\.com|googletagmanager\.com|bugfender|bugsnag\.com|amplitude\.com|mixpanel\.com|segment\.(?:io|com)|posthog\.com|datadoghq|crashlytics|pulse\.walletconnect/i;

const SOURCES = ['src', 'public', 'dok-wallet-blockchain-networks'];
const SKIP = /^(?:node_modules|docs|\..*)$/;
const CODE = /\.(?:jsx?|mjs|tsx?|html)$/;
const files = dir =>
  fs.readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return SKIP.test(entry.name) ? [] : files(file);
    }
    return CODE.test(entry.name) && !/\.test\.jsx?$/.test(entry.name)
      ? [file]
      : [];
  });

it('no package of such a service is installed, not even through another', () => {
  // `"@sentry/core@^8", "@sentry/core@^8.1":` or `lodash@^4:`
  const installed = [...read('yarn.lock').matchAll(/^"?(@?[^@\s"]+)@/gm)].map(
    ([, name]) => name,
  );
  expect(installed.length).toBeGreaterThan(500);
  expect(
    installed.filter(name => PACKAGES.some(start => name.startsWith(start))),
  ).toEqual([]);
});

it('no code names a server of such a service', () => {
  const all = ['next.config.js', ...SOURCES.flatMap(files)];
  expect(all.length).toBeGreaterThan(500);
  expect(all.filter(file => HOSTS.test(read(file)))).toEqual([]);
});
