/** @type {import('next').NextConfig} */
const {version, name} = require('./package.json');
const createNextIntlPlugin = require('next-intl/plugin');
const path = require('path');
const {loadEnvConfig} = require('@next/env');
const {withSentryConfig} = require('@sentry/nextjs/config');

const projectDir = process.cwd();
loadEnvConfig(projectDir);

const withNextIntl = createNextIntlPlugin();

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  // Next.js inline bootstraps, the Lightning SDK's WebAssembly, Google
  // Analytics and reCAPTCHA.
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' https://www.googletagmanager.com https://www.google.com https://www.gstatic.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  // Chain nodes, the backend, WalletConnect relays, Sentry.
  "connect-src 'self' https: wss:",
  "frame-src 'self' https:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

const SECURITY_HEADERS = [
  {key: 'Content-Security-Policy-Report-Only', value: CONTENT_SECURITY_POLICY},
  // Only the wallet's own pages may show it in a frame.
  {key: 'X-Frame-Options', value: 'SAMEORIGIN'},
  {key: 'X-Content-Type-Options', value: 'nosniff'},
  // Page addresses carry the wallet id: other sites get the origin only.
  {key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin'},
  {key: 'Strict-Transport-Security', value: 'max-age=31536000'},
  {key: 'Permissions-Policy', value: 'microphone=(), geolocation=()'},
];
const nextConfig = {
  // Loaded with Node's own require() instead of being bundled. sodium-native
  // is @stellar/stellar-base's optional native signer; bundling it drags in
  // require-addon's dynamic require() and a "critical dependency" warning.
  serverExternalPackages: ['bitcore-lib', 'sodium-native'],
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
    ],
  },
  env: {
    APP_VERSION: version,
    APP_NAME: name,
    DOK_WALLET_BASE_URL: process.env.DOK_WALLET_BASE_URL,
    REDUX_WEB_KEY: process.env.REDUX_WEB_KEY,
    WALLET_CONNECT_ID: process.env.WALLET_CONNECT_ID,
    BREEZ_API_KEY: process.env.BREEZ_API_KEY,
    // Sentry (src/services/logger). Next inlines NEXT_PUBLIC_* on its own, but
    // every client-visible variable is listed here so this block stays the one
    // place to look. The dev switches need it (no prefix), like ENV_MODE.
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
    SENTRY_ENABLE_IN_DEV: process.env.SENTRY_ENABLE_IN_DEV,
    SENTRY_DEV_TOOLS: process.env.SENTRY_DEV_TOOLS,
    SENTRY_DEBUG: process.env.SENTRY_DEBUG,
    ENV_MODE: process.env.ENV_MODE,
  },
  trailingSlash: true,
  reactStrictMode: false,
  // Next 16 bundles with Turbopack by default and refuses `next build` when a
  // custom webpack() is present, so the dev/build scripts pass `--webpack`.
  // Moving off webpack means translating this block: the alias map below to
  // `turbopack.resolveAlias` (with the `browser` condition for the fs /
  // sodium-native stubs), the svgr rule to `turbopack.rules`, and dropping
  // `externals` (optional deps are left unresolved by Turbopack anyway).
  webpack: (config, {dev, isServer}) => {
    config.externals.push('pino-pretty', 'lokijs', 'encoding');
    config.resolve.alias = {
      ...config.resolve.alias,
      tls: path.resolve('./node_modules/tls-browserify'),
      net: path.resolve('./node_modules/net-browserify'),
      http2: path.resolve('./node_modules/http-browserify'),
      http: path.resolve('./node_modules/http-browserify'),
      dns: path.resolve('./node_modules/@i2labs/dns'),
    };
    if (!isServer) {
      config.resolve.alias = {
        ...config.resolve.alias,
        // Node-only modules that browser code never executes but still
        // references statically (libsodium's `if (isNode) require('fs')`,
        // stellar-base's optional `require('sodium-native')`). `false`
        // gives webpack an empty module, which is what stellar-base's own
        // "browser" field asks for. The former bare-fs alias could never run
        // in a browser (it needs the Bare runtime global) and pulled in
        // bare-os's dynamic native require().
        fs: false,
        'sodium-native': false,
      };
    }
    // Local testing only (`yarn dev`), production builds are not affected:
    // pages share one copy of the chain libraries instead of about 160 MB each.
    if (dev && !isServer) {
      config.optimization.splitChunks = {
        cacheGroups: {
          default: false,
          defaultVendors: false,
          libraries: {
            name: 'libraries',
            test: /node_modules|dok-wallet-blockchain-networks/,
            chunks: ({name, runtime}) =>
              runtime === 'webpack' && !name?.startsWith('main'),
            enforce: true,
          },
        },
      };
    }
    config.module.rules.push({
      test: /\.svg$/,
      use: ['@svgr/webpack'],
    });
    return config;
  },
  async rewrites() {
    return [
      // Your existing rewrites...

      // Handle ONLY specific mobile app files - leave other .well-known files untouched
      {
        source: '/.well-known/apple-app-site-association',
        destination: '/api/.well-known/apple-app-site-association',
      },
      {
        source: '/.well-known/assetlinks.json',
        destination: '/api/.well-known/assetlinks.json',
      },
    ];
  },
  async headers() {
    return [
      // Every page. The content-security-policy starts in report-only mode:
      // the browser reports what it would block (developer console) without
      // blocking it. Enforce it once the main flows show no reports.
      {
        source: '/:path*',
        headers: SECURITY_HEADERS,
      },

      // Headers for ONLY mobile app specific files
      {
        source: '/.well-known/apple-app-site-association',
        headers: [
          {
            key: 'Content-Type',
            value: 'application/json',
          },
          {
            key: 'Cache-Control',
            value: 'public, max-age=86400, stale-while-revalidate=604800',
          },
          {
            key: 'Access-Control-Allow-Origin',
            value: '*',
          },
          {
            key: 'Access-Control-Allow-Methods',
            value: 'GET, OPTIONS',
          },
        ],
      },
      {
        source: '/.well-known/assetlinks.json',
        headers: [
          {
            key: 'Content-Type',
            value: 'application/json',
          },
          {
            key: 'Cache-Control',
            value: 'public, max-age=86400, stale-while-revalidate=604800',
          },
          {
            key: 'Access-Control-Allow-Origin',
            value: '*',
          },
          {
            key: 'Access-Control-Allow-Methods',
            value: 'GET, OPTIONS',
          },
        ],
      },
    ];
  },
};

// Sentry wraps last so it sees the final webpack config (next-intl included).
// No source maps: the plugin neither generates nor uploads them, and no Sentry
// release is created. Generating them doubled the build's memory and put
// ~140 MB of server maps into the Amplify Lambda bundle (over its 220 MB cap).
module.exports = withSentryConfig(withNextIntl(nextConfig), {
  silent: !process.env.CI,
  telemetry: false,
  webpack: {
    // Strip the SDK's own debug logging from the bundles, unless a developer
    // asked for it (SENTRY_DEBUG=true also flips `debug` in Sentry.init).
    treeshake: {removeDebugLogging: process.env.SENTRY_DEBUG !== 'true'},
    automaticVercelMonitors: false,
  },
  // No `tunnelRoute`: browser events still go through our own origin, but via
  // the src/app/monitoring route handler (services/logger/tunnel.js). The
  // rewrite-based tunnel tripped Next 16.3's MaxListenersExceededWarning.
  sourcemaps: {disable: true},
  release: {
    create: false,
    // Must equal `releaseName()` in src/services/logger/sentryOptions.js.
    name: `${name}@${version}`,
  },
});
