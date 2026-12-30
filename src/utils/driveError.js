import {NextResponse} from 'next/server';

// Google Drive answers 403 for many things. Only a missing or old sign-in is
// solved by signing in again, so the others keep their own message.
const REFUSALS = {
  storageQuotaExceeded: {
    status: 507,
    code: 'DRIVE_FULL',
    error: 'Your Google Drive is full. Free up some space, then try again.',
  },
  domainPolicy: {
    status: 403,
    code: 'DRIVE_NOT_ALLOWED',
    error:
      'Your Google account does not allow this app to use Google Drive. Please use another Google account.',
  },
};
const BUSY = {
  status: 429,
  code: 'DRIVE_BUSY',
  error: 'Google Drive is busy. Please wait a minute, then try again.',
};
for (const reason of [
  'userRateLimitExceeded',
  'rateLimitExceeded',
  'dailyLimitExceeded',
  'sharingRateLimitExceeded',
]) {
  REFUSALS[reason] = BUSY;
}

// A download asks for text, so its error comes as text too.
const bodyOf = error => {
  const data = error?.response?.data;
  try {
    return typeof data === 'string' ? JSON.parse(data) : data;
  } catch {
    return null;
  }
};
const reasonsOf = error => {
  const list = error?.errors ?? bodyOf(error)?.error?.errors;
  return Array.isArray(list) ? list.map(item => item?.reason) : [];
};

// The library writes the HTTP status into `status` or `code`, by its version.
const statusOf = error =>
  Number(error?.status ?? error?.response?.status ?? error?.code);

/**
 * What the server log may hold of a Drive error. The library's error carries
 * the whole request, and for a backup that is the backup file.
 */
export const describeDriveError = error => ({
  status: statusOf(error) || undefined,
  reasons: reasonsOf(error),
  message: error?.message,
});

/** The answer of the Drive routes without a sign-in, or with an old one. */
export const signInAgainResponse = () =>
  NextResponse.json(
    {error: 'Session expired. Please sign in again.', code: 'AUTH_EXPIRED'},
    {status: 401},
  );

/** The answer of the Drive routes when Google refused or could not be asked. */
export const driveErrorResponse = error => {
  const reason = reasonsOf(error).find(item => Object.hasOwn(REFUSALS, item));
  if (reason) {
    const {status, ...body} = REFUSALS[reason];
    return NextResponse.json(body, {status});
  }
  const status = statusOf(error);
  if (status === 429) {
    const {status: busyStatus, ...body} = BUSY;
    return NextResponse.json(body, {status: busyStatus});
  }
  if (
    status === 401 ||
    status === 403 ||
    error?.message?.includes('invalid authentication credentials')
  ) {
    return signInAgainResponse();
  }
  return NextResponse.json(
    {error: error?.message || 'Internal Server Error'},
    {status: 500},
  );
};
