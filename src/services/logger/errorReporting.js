// Free of side effects, so client components can import it during server
// rendering; sentry.client.js is loaded only once the user has agreed to error
// reports.
import * as Sentry from '@sentry/nextjs';

let isReportingWanted = false;

const isSentryRunning = () => Sentry.getClient()?.getOptions().enabled === true;

// Turning reports off stops collection at once (anything not yet sent is
// dropped) and closes the client in the background. Turning reports on follows
// the latest choice once sentry.client.js has loaded.
export const setSentryEnabled = async enabled => {
  isReportingWanted = enabled;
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
