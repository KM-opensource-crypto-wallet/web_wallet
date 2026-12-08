// Free of side effects, so client components can import it during server
// rendering; sentry.client.js is loaded only when reports are turned back on.
import * as Sentry from '@sentry/nextjs';

const isSentryRunning = () => Sentry.getClient()?.getOptions().enabled === true;

// close() flushes what is queued, then disables the client; turning reports
// back on starts a new one. Scope data (user, whitelabel, device) carries over.
export const setSentryEnabled = async enabled => {
  if (enabled && !isSentryRunning()) {
    const {startSentry} = await import('./sentry.client');
    // A first load of sentry.client.js already starts it with reports on.
    if (!isSentryRunning()) {
      startSentry();
    }
    return;
  }
  if (!enabled && isSentryRunning()) {
    await Sentry.close();
  }
};
