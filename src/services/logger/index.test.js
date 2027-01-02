/**
 * Developer builds print what a file notes, a released page writes nothing, our
 * own server writes one short line, and nothing is ever sent.
 *
 *   npx jest src/services/logger
 */
import {addBreadcrumb, captureError, logger} from 'services/logger';

const METHODS = ['log', 'warn', 'error'];
const printed = () => METHODS.flatMap(name => console[name].mock.calls);
const noteAll = () => {
  logger.debug('a', {n: 1});
  logger.info('b');
  logger.warn('c', {n: 2});
  logger.error('d');
  captureError(new Error('e'), {tags: {area: 'x', op: 'y'}, extra: {n: 3}});
  captureError('without options');
  addBreadcrumb('page', 'Home', {n: 4}, 'info');
};
const run = (mode, runtime) => {
  jest.replaceProperty(process, 'env', {
    ...process.env,
    NODE_ENV: mode,
    NEXT_RUNTIME: runtime,
  });
};

beforeEach(() => {
  METHODS.forEach(name =>
    jest.spyOn(console, name).mockImplementation(() => {}),
  );
  global.fetch = jest.fn();
});
afterEach(() => {
  expect(global.fetch).not.toHaveBeenCalled();
  jest.restoreAllMocks();
});

it('prints in a developer build', () => {
  run('development');
  noteAll();
  expect(console.log.mock.calls).toEqual([
    ['[debug] a', {n: 1}],
    ['[info] b'],
    ['[page] Home', {n: 4}],
  ]);
  expect(console.warn.mock.calls).toEqual([['[warn] c', {n: 2}]]);
  expect(console.error.mock.calls).toEqual([
    ['[error] d'],
    ['[captureError]', new Error('e'), {area: 'x', op: 'y'}, {n: 3}],
    ['[captureError]', 'without options'],
  ]);
});

it('writes nothing on a released page', () => {
  run('production', '');
  noteAll();
  expect(printed()).toEqual([]);
});

describe('on our own server', () => {
  beforeEach(() => run('production', 'nodejs'));

  it('writes warnings and errors as one line, without their details', () => {
    noteAll();
    expect(console.log).not.toHaveBeenCalled();
    expect(console.warn.mock.calls).toEqual([['[warn] c']]);
    expect(console.error.mock.calls).toEqual([
      ['[error] d'],
      ['[error] x y e'],
      ['[error] without options'],
    ]);
  });

  it('cuts out addresses, keys and transactions, and long texts', () => {
    logger.warn('electrum.server_failed', {
      op: 'broadcast',
      message: `refused\n\n[${'02ab'.repeat(200)}] of bc1q${'x'.repeat(38)} at electrum.example.com:50002`,
    });
    captureError(new Error('word '.repeat(200)));
    expect(console.warn).toHaveBeenCalledWith(
      '[warn] electrum.server_failed refused […] of … at electrum.example.com:50002',
    );
    expect(console.error.mock.calls[0][0]).toHaveLength(300);
  });

  it('takes anything as an error', () => {
    [undefined, null, 5, {}].forEach(value => captureError(value));
    expect(console.error).toHaveBeenCalledTimes(4);
  });
});
