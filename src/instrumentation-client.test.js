import {ERROR_REPORTING_CHOICE_KEY} from 'services/logger/errorReporting';

// sentry.client.js queries Client Hints when it loads, so it must not even be
// evaluated for a user who has not agreed.
const mockSentryClientLoaded = jest.fn();
const mockStartSentry = jest.fn();
jest.mock('services/logger/sentry.client', () => {
  mockSentryClientLoaded();
  return {startSentry: mockStartSentry};
});

const storedItems = new Map();

beforeAll(() => {
  globalThis.localStorage = {
    getItem: key => (storedItems.has(key) ? storedItems.get(key) : null),
    setItem: (key, value) => storedItems.set(key, String(value)),
    removeItem: key => storedItems.delete(key),
  };
});

afterAll(() => {
  delete globalThis.localStorage;
});

beforeEach(() => {
  jest.clearAllMocks();
  storedItems.clear();
});

// One page load: the instrumentation file runs before the app renders.
const loadPage = () =>
  jest.isolateModules(() => {
    require('./instrumentation-client');
  });

describe('instrumentation-client', () => {
  it('starts Sentry before the app renders once the user has agreed', () => {
    storedItems.set(ERROR_REPORTING_CHOICE_KEY, 'on');
    loadPage();
    expect(mockStartSentry).toHaveBeenCalledTimes(1);
  });

  it('does not load the Sentry client before the user has chosen', () => {
    loadPage();
    expect(mockSentryClientLoaded).not.toHaveBeenCalled();
    expect(mockStartSentry).not.toHaveBeenCalled();
  });

  it('does not load the Sentry client once the user has said no', () => {
    storedItems.set(ERROR_REPORTING_CHOICE_KEY, 'off');
    loadPage();
    expect(mockSentryClientLoaded).not.toHaveBeenCalled();
  });
});
