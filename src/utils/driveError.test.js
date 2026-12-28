/**
 * What the Drive routes answer when Google refuses: only a sign-in problem
 * sends the user to the sign-in again.
 *
 *   npx jest src/utils/driveError.test.js
 */
import {driveErrorResponse} from 'utils/driveError';

// The shape of the library's errors: the HTTP status in `status`, Google's
// reasons inside the answer.
const googleError = (status, reason) =>
  Object.assign(new Error('Google says no'), {
    status,
    code: status,
    response: {status, data: {error: {errors: [{reason}]}}},
  });
const answerOf = async error => {
  const response = driveErrorResponse(error);
  return [response.status, await response.json()];
};

it.each([
  [403, 'storageQuotaExceeded', 507, 'DRIVE_FULL'],
  [403, 'userRateLimitExceeded', 429, 'DRIVE_BUSY'],
  [403, 'rateLimitExceeded', 429, 'DRIVE_BUSY'],
  [429, 'somethingNew', 429, 'DRIVE_BUSY'],
  [403, 'domainPolicy', 403, 'DRIVE_NOT_ALLOWED'],
  [401, 'authError', 401, 'AUTH_EXPIRED'],
  [403, 'insufficientPermissions', 401, 'AUTH_EXPIRED'],
  // A reason that is also the name of something every object has.
  [403, 'constructor', 401, 'AUTH_EXPIRED'],
])('%i %s becomes %i %s', async (status, reason, answer, code) => {
  const [answered, body] = await answerOf(googleError(status, reason));
  expect(answered).toBe(answer);
  expect(body.code).toBe(code);
  expect(body.error).toMatch(/[.]$/);
});

it('reads the reasons of a download, whose answer is a text', async () => {
  const error = googleError(403, 'userRateLimitExceeded');
  error.response.data = JSON.stringify(error.response.data);
  expect((await answerOf(error))[1].code).toBe('DRIVE_BUSY');
  error.response.data = '<html>Forbidden</html>';
  expect((await answerOf(error))[1].code).toBe('AUTH_EXPIRED');
});

it('reads the reasons of the older library too', async () => {
  const error = Object.assign(new Error('full'), {
    code: '403',
    errors: [{reason: 'storageQuotaExceeded'}],
  });
  expect((await answerOf(error))[0]).toBe(507);
});

it.each([
  [new Error('socket hang up'), 'socket hang up'],
  [undefined, 'Internal Server Error'],
])('keeps any other error a server error', async (error, text) => {
  expect(await answerOf(error)).toEqual([500, {error: text}]);
});
