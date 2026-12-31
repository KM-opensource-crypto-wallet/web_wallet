/**
 *   npx jest src/instrumentation-client.test.js
 */
const NAMES = Object.keys(console).filter(
  name => typeof console[name] === 'function',
);
const original = {...console};
const {NODE_ENV} = process.env;
const load = mode => {
  process.env.NODE_ENV = mode;
  jest.isolateModules(() => require('./instrumentation-client'));
};

afterEach(() => {
  process.env.NODE_ENV = NODE_ENV;
  Object.assign(console, original);
});

it('a released page writes nothing to the console', () => {
  const write = jest.spyOn(process.stdout, 'write').mockReturnValue(true);
  const writeError = jest.spyOn(process.stderr, 'write').mockReturnValue(true);
  load('production');
  ['log', 'info', 'debug', 'warn', 'error', 'trace', 'table', 'dir'].forEach(
    name => console[name]('words of a phrase'),
  );
  console.assert(false, 'words of a phrase');
  const calls = write.mock.calls.length + writeError.mock.calls.length;
  write.mockRestore();
  writeError.mockRestore();
  expect(calls).toBe(0);
});

it('a developer build prints as before', () => {
  load('development');
  NAMES.forEach(name => expect(console[name]).toBe(original[name]));
});
