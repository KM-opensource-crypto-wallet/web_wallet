import {getServerSession} from 'next-auth';
import {google} from 'googleapis';
import {NextResponse} from 'next/server';
import {headers} from 'next/headers';
import {buildAuthOptions} from 'whitelabel/serverAuthOptions';
import {
  describeDriveError,
  driveErrorResponse,
  signInAgainResponse,
} from 'utils/driveError';

const BACKUP_FILE_NAME = 'wallet_backup_encrypted.json';

export async function GET(req) {
  try {
    const headersList = await headers();
    const host = headersList.get('x-forwarded-host') ?? headersList.get('host');
    const session = await getServerSession(buildAuthOptions(host));

    if (!session || !session.accessToken) {
      return signInAgainResponse();
    }

    const auth = new google.auth.OAuth2();
    auth.setCredentials({access_token: session.accessToken});

    const drive = google.drive({version: 'v3', auth});

    // 1. Find the backup file
    const listRes = await drive.files.list({
      q: `name = '${BACKUP_FILE_NAME}' and 'appDataFolder' in parents and trashed = false`,
      spaces: 'appDataFolder',
      fields: 'files(id, name, modifiedTime)',
      orderBy: 'modifiedTime desc',
    });

    const files = listRes.data.files || [];
    if (files.length === 0) {
      return NextResponse.json({error: 'No backup file found'}, {status: 404});
    }

    // Use the most recent file if multiples exist (though backup logic tries to keep one)
    const fileId = files[0].id;

    // 2. Download content
    const getRes = await drive.files.get(
      {fileId: fileId, alt: 'media'},
      {responseType: 'text'}, // Get as text directly
    );

    return NextResponse.json({
      fileContent: getRes.data,
      metadata: files[0],
    });
  } catch (error) {
    console.error('Restore API Error:', describeDriveError(error));
    return driveErrorResponse(error);
  }
}
