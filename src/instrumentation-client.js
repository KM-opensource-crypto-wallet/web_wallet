// Runs in the browser before hydration. Sentry itself starts only once the
// user has agreed to error reports (services/logger/errorReporting.js).
import * as Sentry from '@sentry/nextjs';
import {wasErrorReportingChosen} from 'services/logger/errorReporting';

// A user who agreed on an earlier visit gets Sentry here, before the app
// renders, so errors while it loads and a failed storage bootstrap
// (StorageErrorScreen never mounts AppRouting) are reported. Everyone else
// waits for the choice in AppRouting (setSentryEnabled), which also turns it
// off again if the stored setting says so. A synchronous require rather than
// import(): Sentry must be running before the bootstrap can fail, and
// sentry.client.js (with its Client Hints query) still never runs for users
// who have not agreed.
if (wasErrorReportingChosen()) {
  require('services/logger/sentry.client').startSentry();
}

// Navigation breadcrumbs / router instrumentation (no tracing is sampled).
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
