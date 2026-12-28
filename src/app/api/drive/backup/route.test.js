/**
 * The backup upload route updates the existing Drive file in place and
 * removes older copies only after that succeeded.
 *
 *   npx jest src/app/api/drive/backup/route.test.js
 */
const mockDrive = {
  files: {
    list: jest.fn(),
    update: jest.fn(async () => ({})),
    create: jest.fn(async () => ({data: {id: 'created'}})),
    delete: jest.fn(async () => ({})),
  },
};
jest.mock('next-auth', () => ({
  getServerSession: jest.fn(async () => ({accessToken: 'token'})),
}));
jest.mock('googleapis', () => ({
  google: {
    auth: {OAuth2: jest.fn(() => ({setCredentials: jest.fn()}))},
    drive: jest.fn(() => mockDrive),
  },
}));
jest.mock('next/headers', () => ({
  headers: async () => new Map([['host', 'localhost']]),
}));
jest.mock('whitelabel/serverAuthOptions', () => ({
  buildAuthOptions: jest.fn(() => ({})),
}));

import {format} from 'util';
import {POST} from './route';

const post = () =>
  POST(
    new Request('http://localhost/api/drive/backup', {
      method: 'POST',
      body: JSON.stringify({fileContent: '{"data":"v2-gcm:x"}'}),
    }),
  );

describe('POST /api/drive/backup', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => console.error.mockRestore());

  it('creates the file when there is none', async () => {
    mockDrive.files.list.mockResolvedValue({data: {files: []}});
    const res = await post();
    expect(res.status).toBe(200);
    expect(mockDrive.files.create).toHaveBeenCalledTimes(1);
    expect(mockDrive.files.delete).not.toHaveBeenCalled();
  });

  it('updates the newest file in place and only then deletes older copies', async () => {
    mockDrive.files.list.mockResolvedValue({
      data: {files: [{id: 'newest'}, {id: 'older'}]},
    });
    const res = await post();
    expect(res.status).toBe(200);
    expect(mockDrive.files.list).toHaveBeenCalledWith(
      expect.objectContaining({orderBy: 'modifiedTime desc'}),
    );
    expect(mockDrive.files.update).toHaveBeenCalledWith(
      expect.objectContaining({fileId: 'newest'}),
    );
    expect(mockDrive.files.create).not.toHaveBeenCalled();
    expect(mockDrive.files.delete).toHaveBeenCalledWith({fileId: 'older'});
    expect(mockDrive.files.update.mock.invocationCallOrder[0]).toBeLessThan(
      mockDrive.files.delete.mock.invocationCallOrder[0],
    );
  });

  it('deletes nothing when the upload fails', async () => {
    mockDrive.files.list.mockResolvedValue({
      data: {files: [{id: 'newest'}, {id: 'older'}]},
    });
    mockDrive.files.update.mockRejectedValueOnce(new Error('offline'));
    const res = await post();
    expect(res.status).toBe(500);
    expect(mockDrive.files.delete).not.toHaveBeenCalled();
  });

  it('a refused upload never writes the backup or the sign-in into the server log', async () => {
    const request = {
      url: 'https://www.googleapis.com/upload/drive/v3/files/newest',
      headers: {authorization: 'Bearer sign-in-of-the-user'},
      data: 'v2-gcm:the-whole-backup',
      body: 'v2-gcm:the-whole-backup',
    };
    mockDrive.files.list.mockResolvedValue({data: {files: [{id: 'newest'}]}});
    mockDrive.files.update.mockRejectedValueOnce(
      Object.assign(new Error('The Drive storage quota has been exceeded.'), {
        status: 403,
        config: request,
        response: {
          status: 403,
          config: request,
          data: {error: {errors: [{reason: 'storageQuotaExceeded'}]}},
        },
      }),
    );
    expect((await post()).status).toBe(507);
    const logged = format(...console.error.mock.calls.flat());
    expect(logged).not.toMatch(/the-whole-backup|sign-in-of-the-user/);
    expect(logged).toContain('storageQuotaExceeded');
  });
});

it('says that the Drive is full instead of asking to sign in again', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  mockDrive.files.list.mockResolvedValue({data: {files: []}});
  mockDrive.files.create.mockRejectedValueOnce(
    Object.assign(new Error('full'), {
      status: 403,
      response: {
        data: {error: {errors: [{reason: 'storageQuotaExceeded'}]}},
      },
    }),
  );
  const res = await post();
  console.error.mockRestore();
  expect(res.status).toBe(507);
  expect((await res.json()).code).toBe('DRIVE_FULL');
});
