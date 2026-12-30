import {getServerSession} from 'next-auth';
import {google} from 'googleapis';
import {headers} from 'next/headers';
import {buildAuthOptions} from 'whitelabel/serverAuthOptions';
import {NextResponse} from 'next/server';
import {
  describeDriveError,
  driveErrorResponse,
  signInAgainResponse,
} from 'utils/driveError';

const BACKUP_FILE_NAME = 'wallet_backup_encrypted.json';

async function getBrandSession() {
  const headersList = await headers();
  const host = headersList.get('x-forwarded-host') ?? headersList.get('host');
  return getServerSession(buildAuthOptions(host));
}

export async function POST(req) {
  try {
    const session = await getBrandSession();

    if (!session || !session.accessToken) {
      return signInAgainResponse();
    }

    const {fileContent} = await req.json();

    if (!fileContent) {
      return NextResponse.json(
        {error: 'No file content provided'},
        {status: 400},
      );
    }

    const auth = new google.auth.OAuth2();
    auth.setCredentials({access_token: session.accessToken});

    const drive = google.drive({version: 'v3', auth});

    // 1. List the backup files, newest first
    const listRes = await drive.files.list({
      q: `name = '${BACKUP_FILE_NAME}' and 'appDataFolder' in parents and trashed = false`,
      spaces: 'appDataFolder',
      fields: 'files(id, name, modifiedTime)',
      orderBy: 'modifiedTime desc',
    });

    const [newestFile, ...olderFiles] = listRes.data.files || [];

    const media = {
      mimeType: 'application/json',
      body: fileContent,
    };

    // 2. Write: the newest file is updated in place, so a failed upload
    // leaves the previous backup as it was.
    let fileId;
    if (newestFile) {
      await drive.files.update({fileId: newestFile.id, media});
      fileId = newestFile.id;
    } else {
      const createRes = await drive.files.create({
        resource: {name: BACKUP_FILE_NAME, parents: ['appDataFolder']},
        media,
        fields: 'id',
      });
      fileId = createRes.data.id;
    }

    // 3. Only then remove older copies an earlier run may have left.
    for (const file of olderFiles) {
      await drive.files.delete({fileId: file.id}).catch(() => {});
    }

    return NextResponse.json({success: true, fileId});
  } catch (error) {
    console.error('Backup API Error:', describeDriveError(error));
    return driveErrorResponse(error);
  }
}

export async function DELETE() {
  try {
    const session = await getBrandSession();

    if (!session || !session.accessToken) {
      return signInAgainResponse();
    }

    const auth = new google.auth.OAuth2();
    auth.setCredentials({access_token: session.accessToken});

    const drive = google.drive({version: 'v3', auth});

    const listRes = await drive.files.list({
      q: `name = '${BACKUP_FILE_NAME}' and 'appDataFolder' in parents and trashed = false`,
      spaces: 'appDataFolder',
      fields: 'files(id, name)',
    });

    const files = listRes.data.files || [];
    if (files.length === 0) {
      return NextResponse.json(
        {error: 'No backup file found to delete.'},
        {status: 404},
      );
    }

    for (const file of files) {
      await drive.files.delete({fileId: file.id});
    }

    return NextResponse.json({success: true});
  } catch (error) {
    console.error('Delete Backup API Error:', describeDriveError(error));
    return driveErrorResponse(error);
  }
}
