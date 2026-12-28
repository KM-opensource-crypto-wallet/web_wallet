import {
  baseOptions,
  beforeBreadcrumb,
  beforeSend,
  beforeSendLog,
  environment,
  isSentryEnabled,
} from './sentryOptions';

const HEX64 = 'a'.repeat(64);
const MNEMONIC =
  'abandon ability able about above absent absorb abstract absurd abuse access accident';

const withEnv = (vars, fn) => {
  const saved = {};
  for (const [key, value] of Object.entries(vars)) {
    saved[key] = process.env[key];
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  try {
    return fn();
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
};

describe('isSentryEnabled', () => {
  it('is off without a DSN', () => {
    withEnv({NEXT_PUBLIC_SENTRY_DSN: undefined, NODE_ENV: 'production'}, () =>
      expect(isSentryEnabled()).toBe(false),
    );
  });

  it('is on in production with a DSN', () => {
    withEnv(
      {
        NEXT_PUBLIC_SENTRY_DSN: 'https://k@o1.ingest.us.sentry.io/1',
        NODE_ENV: 'production',
      },
      () => expect(isSentryEnabled()).toBe(true),
    );
  });

  it('is off in development unless SENTRY_ENABLE_IN_DEV is set', () => {
    const dsn = {
      NEXT_PUBLIC_SENTRY_DSN: 'https://k@o1.ingest.us.sentry.io/1',
      NODE_ENV: 'development',
    };
    withEnv({...dsn, SENTRY_ENABLE_IN_DEV: undefined}, () =>
      expect(isSentryEnabled()).toBe(false),
    );
    withEnv({...dsn, SENTRY_ENABLE_IN_DEV: 'true'}, () =>
      expect(isSentryEnabled()).toBe(true),
    );
  });
});

describe('environment', () => {
  it('follows the ENV_MODE switch the app already uses', () => {
    withEnv({ENV_MODE: 'DEV'}, () => expect(environment()).toBe('development'));
    withEnv({ENV_MODE: 'PROD'}, () => expect(environment()).toBe('production'));
    withEnv({ENV_MODE: undefined}, () =>
      expect(environment()).toBe('production'),
    );
  });
});

describe('baseOptions', () => {
  it('captures errors, logs and breadcrumbs only', () => {
    const options = baseOptions();
    expect(options.enableLogs).toBe(true);
    expect(options.tracesSampleRate).toBe(0);
    expect(options.sendDefaultPii).toBe(false);
    expect(options.maxBreadcrumbs).toBe(50);
    expect(options.ignoreErrors.length).toBeGreaterThan(0);
    expect(options.beforeSend).toBe(beforeSend);
    expect(options.beforeBreadcrumb).toBe(beforeBreadcrumb);
    expect(options.beforeSendLog).toBe(beforeSendLog);
  });

  it('names the release after the package version', () => {
    withEnv({APP_NAME: 'dokwallet-desktop', APP_VERSION: '0.1.7'}, () =>
      expect(baseOptions().release).toBe('dokwallet-desktop@0.1.7'),
    );
  });

  it('only turns on SDK debug output in development when asked', () => {
    withEnv({ENV_MODE: 'DEV', SENTRY_DEBUG: 'true'}, () =>
      expect(baseOptions().debug).toBe(true),
    );
    withEnv({ENV_MODE: 'PROD', SENTRY_DEBUG: 'true'}, () =>
      expect(baseOptions().debug).toBe(false),
    );
  });
});

describe('beforeSend', () => {
  it('scrubs the message, exception values, extra and tags', () => {
    const event = beforeSend({
      message: `Phrase: ${MNEMONIC}`,
      exception: {values: [{value: `key ${HEX64}`}]},
      extra: {privateKey: HEX64, tx_hash: HEX64, chain: 'ethereum'},
      tags: {password: 'x', area: 'send'},
    });
    expect(event.message).toBe('Phrase: [REDACTED_MNEMONIC]');
    expect(event.exception.values[0].value).toBe('key [REDACTED_HEX]');
    expect(event.extra).toEqual({tx_hash: HEX64, chain: 'ethereum'});
    expect(event.tags).toEqual({area: 'send'});
  });

  it('leaves no amount in a report, a log line or a breadcrumb', () => {
    const text =
      'The swap was stopped: the provider asks for 1.25 ETH instead of 1.2 ETH. Choose another provider or enter that amount.';
    const hidden =
      'The swap was stopped: the provider asks for [AMOUNT] ETH instead of [AMOUNT] ETH. Choose another provider or enter that amount.';
    const event = beforeSend({exception: {values: [{value: text}]}});
    expect(event.exception.values[0].value).toBe(hidden);
    expect(
      beforeSendLog({message: `errorr in exchange Error: ${text}`}).message,
    ).toBe(`errorr in exchange Error: ${hidden}`);
    expect(
      beforeBreadcrumb({
        category: 'redux',
        message: 'exchange/calculateExchange/rejected',
        data: {payload: text},
      }).data,
    ).toEqual({payload: hidden});
  });

  it('keeps only the user id and drops the request', () => {
    const event = beforeSend({
      user: {id: 'abc', ip_address: '1.2.3.4', email: 'x@y.z'},
      request: {url: 'https://x', headers: {cookie: 'a'}},
    });
    expect(event.user).toEqual({id: 'abc'});
    expect(event.request).toBeUndefined();
  });

  it('drops a user without an id', () => {
    expect(beforeSend({user: {ip_address: '1.2.3.4'}}).user).toBeUndefined();
  });

  it('keeps the white label id tag and log attribute filterable', () => {
    const WL_ID = '64b7f0c2a1e4d5f6a7b8c9d0';
    const tags = {white_label_id: WL_ID, whitelabel: 'dok wallet'};
    expect(beforeSend({tags: {...tags}}).tags).toEqual(tags);
    expect(beforeSendLog({attributes: {...tags}}).attributes).toEqual(tags);
    // Any other id is still removed.
    expect(beforeSend({tags: {order: WL_ID}}).tags).toEqual({
      order: '[REDACTED_ID]',
    });
  });
});

// The address of a page names the wallet, and in a payment link the receiver,
// the amount and the memo.
describe('page addresses', () => {
  const PAGE = `/wallet/6f1c2b34-1111-4222-8333-abcdefabcdef/home/send/solana-sol/send-funds`;
  const LINK = `${PAGE}?address=7xKX&amount=12.5&memo=rent`;
  const ROUTE = '/wallet/:id/home/send/solana-sol/send-funds';
  const secretsOf = value => JSON.stringify(value).match(/6f1c2b34|12\.5|rent/);

  it('leaves the path out of the report of a server error', () => {
    const event = beforeSend({
      request: {url: LINK},
      contexts: {
        nextjs: {
          request_path: LINK,
          router_kind: 'App Router',
          router_path: '/wallet/[clientId]/home',
        },
      },
    });
    expect(event.contexts.nextjs).toEqual({
      router_kind: 'App Router',
      router_path: '/wallet/[clientId]/home',
    });
    expect(secretsOf(event)).toBeNull();
  });

  it('keeps only the route of a script inside of the page', () => {
    const script = 'https://app.test/_next/static/chunks/main-1a2b.js?dpl=7';
    const onServer =
      '/var/task/.next/server/app/wallet/[clientId]/page_client-reference-manifest.js';
    const event = beforeSend({
      exception: {
        values: [
          {
            value: 'x',
            stacktrace: {
              frames: [
                {filename: `https://app.test${LINK}`, abs_path: LINK},
                // What the SDK makes of it before beforeSend.
                {filename: `app://${LINK}`, abs_path: `app://${LINK}`},
                {filename: script, abs_path: script},
                {filename: onServer, abs_path: 'node:internal/process/task'},
                {filename: '<anonymous>'},
              ],
            },
          },
          {value: 'no stack'},
        ],
      },
    });
    expect(event.exception.values[0].stacktrace.frames).toEqual([
      {filename: `https://app.test${ROUTE}`, abs_path: ROUTE},
      {filename: `app://${ROUTE}`, abs_path: `app://${ROUTE}`},
      {filename: script, abs_path: script},
      {filename: onServer, abs_path: 'node:internal/process/task'},
      {filename: '<anonymous>'},
    ]);
  });

  it('keeps only the route in the name of a request', () => {
    expect(beforeSend({transaction: `GET ${LINK}`}).transaction).toBe(
      `GET ${ROUTE}`,
    );
    const pattern = 'GET /wallet/[clientId]/home';
    expect(beforeSend({transaction: pattern}).transaction).toBe(pattern);
  });

  it('keeps only the routes of a page change', () => {
    const crumb = beforeBreadcrumb({
      category: 'navigation',
      data: {from: '/auth/login?redirectRoute=%2Fwallet', to: LINK},
    });
    expect(crumb.data).toEqual({from: '/auth/login', to: ROUTE});
  });
});

describe('beforeBreadcrumb', () => {
  it('drops console breadcrumbs below info', () => {
    expect(beforeBreadcrumb({category: 'console', level: 'log'})).toBeNull();
    expect(beforeBreadcrumb({category: 'console', level: 'debug'})).toBeNull();
    expect(
      beforeBreadcrumb({category: 'console', level: 'warning'}),
    ).not.toBeNull();
  });

  it('drops console breadcrumbs injected by in-app browsers', () => {
    expect(
      beforeBreadcrumb({
        category: 'console',
        level: 'info',
        message: 'FBNavLargestContentfulPaint:1790',
      }),
    ).toBeNull();
  });

  it('scrubs message and data on other breadcrumbs', () => {
    const crumb = beforeBreadcrumb({
      category: 'ui.toast',
      level: 'error',
      message: `sent ${HEX64}`,
      data: {phrase: MNEMONIC, tx_hash: HEX64, ok: true},
    });
    expect(crumb.message).toBe('sent [REDACTED_HEX]');
    expect(crumb.data).toEqual({tx_hash: HEX64, ok: true});
  });
});

describe('beforeSendLog', () => {
  it('scrubs message and attributes', () => {
    const log = beforeSendLog({
      level: 'info',
      message: `Imported: ${MNEMONIC}`,
      attributes: {privateKey: HEX64, tx_hash: HEX64, chain: 'solana'},
    });
    expect(log.message).toBe('Imported: [REDACTED_MNEMONIC]');
    expect(log.attributes).toEqual({tx_hash: HEX64, chain: 'solana'});
  });

  it('drops console output injected by in-app browsers and extensions', () => {
    expect(
      beforeSendLog({level: 'log', message: 'FBNavFirstContentfulPaint:1790'}),
    ).toBeNull();
    expect(
      beforeSendLog({
        level: 'log',
        message: '%c[ResourceDetector] color: #0066cc; all links count 0',
      }),
    ).toBeNull();
    expect(
      beforeSendLog({level: 'info', message: 'dokapi.failed'}),
    ).not.toBeNull();
  });

  describe('in the browser', () => {
    beforeAll(() => {
      global.window = {};
    });
    afterAll(() => {
      delete global.window;
    });

    // A script V8 attributes to an extension URL, as Chrome does for one an
    // extension injects into the page. It logs from a timer callback, so the
    // extension script is the origin of the call stack.
    const logFromExtension = () =>
      new Promise(resolve => {
        const vm = require('vm');
        const run = vm.runInThisContext(
          '(hook, done) => setImmediate(() => done(hook({level: "log", message: "injected"})))',
          {filename: 'chrome-extension://abcdefghijklmnop/inject.js'},
        );
        run(beforeSendLog, resolve);
      });

    it('drops a log whose call started in an extension script', async () => {
      await expect(logFromExtension()).resolves.toBeNull();
    });

    it('keeps a log whose call started in app code', () => {
      expect(
        beforeSendLog({level: 'log', message: 'browser details Safari_27.0'}),
      ).not.toBeNull();
    });
  });
});

describe('beforeSend', () => {
  it('drops events from browsers below the syntax baseline', () => {
    expect(
      beforeSend({
        message: 'x',
        contexts: {browser: {name: 'Chrome', version: '79'}},
      }),
    ).toBeNull();
  });

  it('drops events with non-browser (Deno) runtime frames', () => {
    expect(
      beforeSend({
        exception: {
          values: [
            {
              type: 'TypeError',
              value: 'x',
              stacktrace: {frames: [{filename: 'ext:core/01_core.js'}]},
            },
          ],
        },
      }),
    ).toBeNull();
  });

  it('keeps and scrubs an ordinary event', () => {
    const event = beforeSend({
      message: `key ${HEX64}`,
      contexts: {browser: {name: 'Chrome', version: '153.0.1.2'}},
      request: {url: 'https://x/?a=1'},
    });
    expect(event).not.toBeNull();
    expect(event.message).not.toContain(HEX64);
    expect(event.request).toBeUndefined();
  });
});
