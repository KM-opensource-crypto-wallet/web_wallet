import {NextResponse} from 'next/server';
import {getPayloadProblem} from 'utils/electrumPayload';
import {
  isKnownElectrumOp,
  runElectrumQueryOnServer,
} from 'utils/electrumServer';
import {logger} from 'services/logger';
import {readBodyWithLimit} from 'services/logger/tunnel';
import {tagRequestScope} from 'whitelabel/serverWhiteLabel';

// Bitcoin data for the web wallet: browsers cannot open raw TCP sockets, so the
// browser posts here and utils/electrumServer runs the Electrum client over
// Node TLS. If it fails this returns 502 and the browser falls back to the
// backend providers (see bitcoinDataSource).
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Room for the largest standard transaction: 400 KB, twice that as hex. A
// refused request goes to the backend providers too.
const MAX_BODY_BYTES = 1024 * 1024;

const refuse = (error, status, headers) =>
  NextResponse.json({ok: false, error}, {status, headers});

export async function POST(req) {
  tagRequestScope(req);
  let op;
  try {
    // The declared length can be absent or wrong, so the stream is capped too.
    const bytes =
      Number(req.headers.get('content-length')) > MAX_BODY_BYTES
        ? null
        : await readBodyWithLimit(req.body, MAX_BODY_BYTES);
    if (!bytes) {
      // What is left of the request stays unread, so nothing may follow it on
      // the same connection.
      return refuse('request too large', 413, {Connection: 'close'});
    }
    const body = JSON.parse(new TextDecoder().decode(bytes));
    op = body?.op;
    if (!isKnownElectrumOp(op)) {
      return refuse(
        `unknown op: ${typeof op === 'string' ? op : typeof op}`,
        400,
      );
    }
    const payload = body.payload || {};
    const problem = getPayloadProblem(op, payload);
    if (problem) {
      return refuse(problem, 400);
    }
    const result = await runElectrumQueryOnServer(op, payload);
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
