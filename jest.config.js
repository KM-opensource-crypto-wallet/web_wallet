const nextJest = require('next/jest');

// next/jest gives us the app's own SWC transform, so no babel config is added
// at the repo root -- a root babel.config.js would switch the whole Next build
// off SWC. It also loads .env and ignores node_modules/.next for us.
const createJestConfig = nextJest({dir: './'});

/** @type {import('jest').Config} */
const config = {
  // These suites exercise pure service logic, not React trees.
  testEnvironment: 'node',
  // This app's tests, plus the shared submodule's service/ and helper/ suites.
  // Those became runnable here once the Electrum transport moved into
  // utils/electrumTransport: nothing under those two directories reaches for a
  // React Native module any more. cryptoChain/ and redux/ are still excluded --
  // they need RN mocks (tronweb interop, the native crypto shim) that only the
  // mobile app provides.
  roots: [
    '<rootDir>/src',
    '<rootDir>/dok-wallet-blockchain-networks/service',
    '<rootDir>/dok-wallet-blockchain-networks/helper',
    // Shared secure-storage code. `security/*` resolves to this app's
    // WebCrypto + IndexedDB adapters, so running these suites here is what
    // proves the vault envelope is identical on both platforms.
    '<rootDir>/dok-wallet-blockchain-networks/security',
    '<rootDir>/dok-wallet-blockchain-networks/redux/storage',
    '<rootDir>/dok-wallet-blockchain-networks/redux/wallets',
    '<rootDir>/dok-wallet-blockchain-networks/redux/auth',
  ],
  // These thunk suites run against RN-only mocks (redux-mock-store); they
  // stay mobile-repo suites.
  testPathIgnorePatterns: [
    '/node_modules/',
    '/.next/',
    '<rootDir>/dok-wallet-blockchain-networks/redux/wallets/walletSlice.test.js',
    '<rootDir>/dok-wallet-blockchain-networks/redux/wallets/walletsSlice.walletConnect.test.js',
    '<rootDir>/dok-wallet-blockchain-networks/redux/wallets/walletsSlice.sendFunds.test.js',
  ],
  // services/logger imports @sentry/nextjs, which needs a browser/Node runtime
  // the tests do not have; jest.setup.js stubs the SDK surface.
  setupFiles: ['<rootDir>/jest.setup.js'],
  // Mirrors the "paths" map in jsconfig.json.
  moduleNameMapper: {
    '^src/(.*)$': '<rootDir>/src/$1',
    '^dok-wallet-blockchain-networks/(.*)$':
      '<rootDir>/dok-wallet-blockchain-networks/$1',
    '^app/(.*)$': '<rootDir>/src/app/$1',
    '^assets/(.*)$': '<rootDir>/src/assets/$1',
    '^components/(.*)$': '<rootDir>/src/components/$1',
    '^data/(.*)$': '<rootDir>/src/data/$1',
    '^pages/(.*)$': '<rootDir>/src/pages/$1',
    '^redux/(.*)$': '<rootDir>/src/redux/$1',
    '^services/(.*)$': '<rootDir>/src/services/$1',
    '^whitelabel/(.*)$': '<rootDir>/src/whitelabel/$1',
    '^utils/(.*)$': '<rootDir>/src/utils/$1',
    '^myWallet/(.*)$': '<rootDir>/src/myWallet/$1',
    '^security/(.*)$': '<rootDir>/src/security/$1',
    '^theme/(.*)$': '<rootDir>/src/theme/$1',
  },
};

// next/jest leaves node_modules untransformed, except a short list of its
// own packages. xrpl's @xrplf/isomorphic ships its own copy of @noble/hashes
// as ES modules, which jest cannot load as they are, so @noble is added to
// that list. A path is skipped when ANY "node_modules/<name>/" in it is not
// on the list, so both the outer package and the nested one are named.
const ESM_PACKAGES = ['@xrplf', '@noble', 'xrpl-secret-numbers', '@scure'];

module.exports = async () => {
  const resolved = await createJestConfig(config)();
  return {
    ...resolved,
    transformIgnorePatterns: (resolved.transformIgnorePatterns || []).map(
      pattern =>
        pattern.replace('(geist|', `(geist|${ESM_PACKAGES.join('|')}|`),
    ),
  };
};
