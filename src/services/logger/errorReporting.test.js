import * as Sentry from '@sentry/nextjs';

// One page load: a fresh module registry, so sentry.client.js is loaded only
// by the dynamic import inside errorReporting.js, as in the browser.
const onPageLoad = test =>
  jest.isolateModulesAsync(async () => {
    await test(require('./errorReporting'));
  });

const runningClient = () => {
  const options = {enabled: true};
  return {getOptions: () => options};
};

// A close() whose flush is still running, as when reports go off mid-session.
const holdClose = () => {
  let finishClose;
  Sentry.close.mockImplementationOnce(
    () => new Promise(resolve => (finishClose = () => resolve(true))),
  );
  return () => finishClose();
};

const isRunning = () => Sentry.getClient()?.getOptions().enabled === true;

// The browser's localStorage, which outlives a page load.
const storedItems = new Map();
const fakeLocalStorage = {
  getItem: key => (storedItems.has(key) ? storedItems.get(key) : null),
  setItem: (key, value) => storedItems.set(key, String(value)),
  removeItem: key => storedItems.delete(key),
};

beforeAll(() => {
  globalThis.localStorage = fakeLocalStorage;
});

afterAll(() => {
  delete globalThis.localStorage;
});

beforeEach(() => {
  jest.clearAllMocks();
  storedItems.clear();
  Sentry.getClient.mockReturnValue(undefined);
  Sentry.init.mockImplementation(() =>
    Sentry.getClient.mockReturnValue(runningClient()),
  );
  // Like the SDK: the closed client stays on the scope, disabled.
  Sentry.close.mockImplementation(() => {
    Sentry.getClient().getOptions().enabled = false;
    return Promise.resolve(true);
  });
});

describe('setSentryEnabled', () => {
  it('does not start Sentry before the user agrees', () =>
    onPageLoad(async errorReporting => {
      await errorReporting.setSentryEnabled(false);
      expect(Sentry.init).not.toHaveBeenCalled();
      expect(Sentry.close).not.toHaveBeenCalled();
    }));

  it('starts Sentry once the user agrees', () =>
    onPageLoad(async errorReporting => {
      await errorReporting.setSentryEnabled(true);
      expect(Sentry.init).toHaveBeenCalledTimes(1);
    }));

  it('stops collecting at once and closes in the background', () =>
    onPageLoad(async errorReporting => {
      await errorReporting.setSentryEnabled(true);
      holdClose();
      await errorReporting.setSentryEnabled(false);
      expect(isRunning()).toBe(false);
      expect(Sentry.close).toHaveBeenCalledTimes(1);
    }));

  it('starts Sentry again when reports are turned back on', () =>
    onPageLoad(async errorReporting => {
      await errorReporting.setSentryEnabled(true);
      await errorReporting.setSentryEnabled(false);
      await errorReporting.setSentryEnabled(true);
      expect(Sentry.init).toHaveBeenCalledTimes(2);
    }));

  it('starts a new client while the old one is still closing', () =>
    onPageLoad(async errorReporting => {
      await errorReporting.setSentryEnabled(true);
      const finishClose = holdClose();
      const closing = errorReporting.setSentryEnabled(false);
      await errorReporting.setSentryEnabled(true);
      expect(Sentry.init).toHaveBeenCalledTimes(2);
      expect(isRunning()).toBe(true);
      finishClose();
      await closing;
    }));

  it('ends off when reports go off, on and off again quickly', () =>
    onPageLoad(async errorReporting => {
      await errorReporting.setSentryEnabled(true);
      const finishClose = holdClose();
      const closing = errorReporting.setSentryEnabled(false);
      const opening = errorReporting.setSentryEnabled(true);
      const closingAgain = errorReporting.setSentryEnabled(false);
      finishClose();
      await Promise.all([closing, opening, closingAgain]);
      expect(isRunning()).toBe(false);
    }));

  it('stays off when reports are turned off while Sentry is loading', () =>
    onPageLoad(async errorReporting => {
      const opening = errorReporting.setSentryEnabled(true);
      const closing = errorReporting.setSentryEnabled(false);
      await Promise.all([opening, closing]);
      expect(Sentry.init).not.toHaveBeenCalled();
    }));

  it('keeps the running client when reports stay on', () =>
    onPageLoad(async errorReporting => {
      await errorReporting.setSentryEnabled(true);
      await errorReporting.setSentryEnabled(true);
      expect(Sentry.init).toHaveBeenCalledTimes(1);
      expect(Sentry.close).not.toHaveBeenCalled();
    }));
});

describe('stored error-report choice', () => {
  it('is not set before the user chooses', () =>
    onPageLoad(async errorReporting => {
      expect(errorReporting.wasErrorReportingChosen()).toBe(false);
    }));

  it('is set on the next page load once the user agreed', async () => {
    await onPageLoad(errorReporting => errorReporting.setSentryEnabled(true));
    await onPageLoad(async errorReporting => {
      expect(errorReporting.wasErrorReportingChosen()).toBe(true);
    });
  });

  it('follows a later "no"', async () => {
    await onPageLoad(async errorReporting => {
      await errorReporting.setSentryEnabled(true);
      await errorReporting.setSentryEnabled(false);
    });
    await onPageLoad(async errorReporting => {
      expect(errorReporting.wasErrorReportingChosen()).toBe(false);
    });
  });

  it('is gone after "Delete all data" clears it', () =>
    onPageLoad(async errorReporting => {
      await errorReporting.setSentryEnabled(true);
      errorReporting.clearErrorReportingChoice();
      expect(errorReporting.wasErrorReportingChosen()).toBe(false);
    }));

  it('still starts Sentry when the browser blocks storage', () =>
    onPageLoad(async errorReporting => {
      const blocked = () => {
        throw new Error('SecurityError');
      };
      const spies = [
        jest.spyOn(fakeLocalStorage, 'getItem').mockImplementation(blocked),
        jest.spyOn(fakeLocalStorage, 'setItem').mockImplementation(blocked),
      ];
      try {
        await errorReporting.setSentryEnabled(true);
        expect(Sentry.init).toHaveBeenCalledTimes(1);
        expect(errorReporting.wasErrorReportingChosen()).toBe(false);
      } finally {
        spies.forEach(spy => spy.mockRestore());
      }
    }));
});
