import {NextResponse} from 'next/server';
import {
  isKnownElectrumOp,
  runElectrumQueryOnServer,
} from 'utils/electrumServer';
import {logger} from 'services/logger';
import {tagRequestScope} from 'whitelabel/serverWhiteLabel';

// Bitcoin data for the web wallet: browsers cannot open raw TCP sockets, so the
// browser posts here and utils/electrumServer runs the Electrum client over
// Node TLS. If it fails this returns 502 and the browser falls back to the
// backend providers (see bitcoinDataSource).
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req) {
  tagRequestScope(req);
  let op;
  try {
    const body = await req.json();
    op = body?.op;
    if (!isKnownElectrumOp(op)) {
      return NextResponse.json(
        {ok: false, error: `unknown op: ${op}`},
        {status: 400},
      );
    }
    const result = await runElectrumQueryOnServer(op, body?.payload || {});
    return NextResponse.json({ok: true, result});
  } catch (e) {
    // The browser falls back to the backend providers, so this is a warning
    // log rather than an issue.
    logger.warn('electrum.server_failed', {op, message: e?.message});
    // The message is passed through verbatim: the browser's broadcast
    // idempotency check matches on the server's own wording. `notReached`
    // says that no Electrum server got the request.
    return NextResponse.json(
      {
        ok: false,
        error: e?.message || 'electrum error',
        op,
        notReached: e?.notReached,
      },
      {status: 502},
    );
  }
}
