import * as Sentry from '@sentry/nextjs';

// Loads the page the way the browser does: sentry.client.js runs first.
const loadErrorReporting = () => {
  let errorReporting;
  jest.isolateModules(() => {
    require('./sentry.client');
    errorReporting = require('./errorReporting');
  });
  return errorReporting;
};

const runningClient = () => ({getOptions: () => ({enabled: true})});

beforeEach(() => {
  jest.clearAllMocks();
  Sentry.getClient.mockReturnValue(undefined);
  Sentry.init.mockImplementation(() =>
    Sentry.getClient.mockReturnValue(runningClient()),
  );
  Sentry.close.mockImplementation(() => {
    Sentry.getClient.mockReturnValue(undefined);
    return Promise.resolve(true);
  });
});

describe('setSentryEnabled', () => {
  it('closes the running client when reports are turned off', async () => {
    const errorReporting = loadErrorReporting();
    await errorReporting.setSentryEnabled(false);
    expect(Sentry.close).toHaveBeenCalledTimes(1);
  });

  it('starts a new client when reports are turned back on', async () => {
    const errorReporting = loadErrorReporting();
    await errorReporting.setSentryEnabled(false);
    await errorReporting.setSentryEnabled(true);
    expect(Sentry.init).toHaveBeenCalledTimes(2);
  });

  it('keeps the running client when reports stay on', async () => {
    const errorReporting = loadErrorReporting();
    await errorReporting.setSentryEnabled(true);
    expect(Sentry.init).toHaveBeenCalledTimes(1);
    expect(Sentry.close).not.toHaveBeenCalled();
  });
});
