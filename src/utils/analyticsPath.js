/*
 * What Google Analytics may see of a page address: the route only. Ids in
 * the path (wallet ids, coin slugs with addresses, transaction hashes) are
 * replaced by ":id", and the query and hash are dropped.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Long tokens: addresses, hashes, encoded URLs.
const LONG_TOKEN = /^[A-Za-z0-9_%.:-]{20,}$/;

export const analyticsPathOf = pathname => {
  if (typeof pathname !== 'string' || !pathname.startsWith('/')) {
    return '/';
  }
  const path = pathname.split(/[?#]/)[0];
  return path
    .split('/')
    .map(segment => {
      let decoded = segment;
      try {
        decoded = decodeURIComponent(segment);
      } catch (e) {
        // keep as is
      }
      return UUID.test(decoded) ||
        LONG_TOKEN.test(segment) ||
        /\d{6,}/.test(decoded) ||
        decoded.includes('/')
        ? ':id'
        : segment;
    })
    .join('/');
};
