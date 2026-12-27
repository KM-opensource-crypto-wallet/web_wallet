import {GET} from './route';

// `Request` does not let a test set the host header, so a plain one is used.
const get = (host, ...path) =>
  GET(
    {headers: {get: name => (name === 'host' ? host : null)}},
    {params: Promise.resolve({path})},
  );

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('GET /.well-known/*', () => {
  it.each([
    ['app.kimlwallet.com', 'assetlinks.json'],
    ['app.kimlwallet.com', 'apple-app-site-association'],
    ['app.dokwallet.com', 'assetlinks.json'],
    ['app.dokwallet.com', 'apple-app-site-association'],
  ])('serves %s %s', async (host, file) => {
    const res = await get(host, file);
    expect(res.status).toBe(200);
    expect(await res.json()).toBeTruthy();
  });

  it.each([
    ['app.kimlwallet.com', 'nope'],
    ['app.kimlwallet.com', 'constructor'],
    ['app.kimlwallet.com', 'toString'],
    ['app.kimlwallet.com', '__proto__'],
    ['unknown.example', 'assetlinks.json'],
    ['constructor', 'assetlinks.json'],
    ['__proto__', 'assetlinks.json'],
    [null, 'assetlinks.json'],
  ])('answers 404 for %s %s', async (host, file) => {
    expect((await get(host, file)).status).toBe(404);
  });
});
