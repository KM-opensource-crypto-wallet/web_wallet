// Runs in the browser before hydration. Sentry itself starts only once the
// user has agreed to error reports (services/logger/errorReporting.js).
import * as Sentry from '@sentry/nextjs';

// Navigation breadcrumbs / router instrumentation (no tracing is sampled).
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
