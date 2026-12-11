// Free of side effects, so client components can import it during server
// rendering; sentry.client.js is loaded only once the user has agreed to error
// reports.
import * as Sentry from '@sentry/nextjs';

let isReportingWanted = false;

const isSentryRunning = () => Sentry.getClient()?.getOptions().enabled === true;

// A copy of the user's choice in localStorage. The settings slice can only be
// read after the IndexedDB bootstrap, and errors while the app loads or a
// failed bootstrap (StorageErrorScreen never mounts AppRouting) happen before
// it; instrumentation-client.js reads this copy to start Sentry first thing for
// users who agreed. One flag, nothing secret. Storage can be blocked (Safari
// with all cookies blocked throws on access), so every use is guarded.
export const ERROR_REPORTING_CHOICE_KEY = 'error_reports';

const choiceStorage = () =>
  typeof localStorage !== 'undefined' ? localStorage : null;

const saveChoice = enabled => {
  try {
    choiceStorage()?.setItem(
      ERROR_REPORTING_CHOICE_KEY,
      enabled ? 'on' : 'off',
    );
  } catch (e) {
    // Never let observability break the app.
  }
};

/** Whether the user agreed to error reports on an earlier visit. */
export const wasErrorReportingChosen = () => {
  try {
    return choiceStorage()?.getItem(ERROR_REPORTING_CHOICE_KEY) === 'on';
  } catch (e) {
    return false;
  }
};

/** "Delete all data": the next visit asks again before anything is sent. */
export const clearErrorReportingChoice = () => {
  choiceStorage()?.removeItem(ERROR_REPORTING_CHOICE_KEY);
};

// Turning reports off stops collection at once (anything not yet sent is
// dropped) and closes the client in the background. Turning reports on follows
// the latest choice once sentry.client.js has loaded. AppRouting calls this
// with the rehydrated setting, which also keeps the copy above in step with it.
export const setSentryEnabled = async enabled => {
  isReportingWanted = enabled;
  saveChoice(enabled);
  if (enabled) {
    const {startSentry} = await import('./sentry.client');
    if (isReportingWanted && !isSentryRunning()) {
      startSentry();
    }
    return;
  }
  if (isSentryRunning()) {
    Sentry.getClient().getOptions().enabled = false;
    Sentry.close();
  }
};
