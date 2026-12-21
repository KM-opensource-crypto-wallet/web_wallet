import NextAuth from 'next-auth';
import {buildAuthOptions} from 'whitelabel/serverAuthOptions';

async function handler(req, ctx) {
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  // This route answers the browser: the Google access token stays on the
  // server (see buildAuthOptions).
  return NextAuth(req, ctx, buildAuthOptions(host, {exposeAccessToken: false}));
}

export {handler as GET, handler as POST};
