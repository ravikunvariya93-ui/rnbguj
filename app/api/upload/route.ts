import { NextRequest, NextResponse } from 'next/server';
import { put } from '@vercel/blob';
import path from 'path';
import { auth } from '@/auth';

const ALLOWED_FOLDERS = new Set(['excess-proposals', 'time-limit-proposals', 'bills', 'tenders', 'packages', 'progress', 'knowledge', 'road-registry']);
const MAX_FILE_BYTES = 50 * 1024 * 1024;

export async function POST(req: NextRequest) {
    try {
        const session = await auth();
        if (!session?.user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        const contentLength = Number(req.headers.get('content-length') || 0);
        if (contentLength > MAX_FILE_BYTES + 64 * 1024) {
            return NextResponse.json({ error: 'File too large. Max 50MB.' }, { status: 400 });
        }

        let formData: FormData;
        try {
            formData = await req.formData();
        } catch {
            return NextResponse.json({ error: 'Could not parse upload body. File may exceed the 50MB limit.' }, { status: 413 });
        }
        const file = formData.get('file') as File | null;
        const requestedFolder = ((formData.get('folder') as string) || 'excess-proposals').replace(/[^a-zA-Z0-9-]/g, '');
        const subfolder = ALLOWED_FOLDERS.has(requestedFolder) ? requestedFolder : 'excess-proposals';

        if (!file) {
            return NextResponse.json({ error: 'No file provided' }, { status: 400 });
        }

        if (file.size > MAX_FILE_BYTES) {
            return NextResponse.json({ error: 'File too large. Max 50MB.' }, { status: 400 });
        }

        // Validate by extension. Browsers report inconsistent MIME types for
        // KML/KMZ/CAD files, so trusting the extension is more reliable here.
        const allowedExtensions = [
            '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.ppt', '.pptx', '.txt', '.rtf',
            '.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif', '.gif', '.bmp',
            '.mp4', '.webm', '.mov', '.m4v', '.ogg', '.ogv',
            '.kml', '.kmz', '.zip', '.rar', '.7z', '.dwg', '.dxf',
        ];
        const ext = path.extname(file.name).toLowerCase();
        if (!allowedExtensions.includes(ext)) {
            return NextResponse.json(
                { error: 'Unsupported file type. Allowed: photos, videos, PDF, Word, Excel, PowerPoint, KML/KMZ, ZIP, DWG/DXF.' },
                { status: 400 }
            );
        }

        // Sanitize and create unique filename
        const safeOriginalName = file.name.replace(/[^a-zA-Z0-9.-]/g, '_');
        const uniquePrefix = `${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
        const finalFilename = `${uniquePrefix}_${safeOriginalName}`;

        // Upload to Vercel Blob — don't trust client MIME
        const contentTypeByExt: Record<string, string> = {
            '.pdf': 'application/pdf',
            '.doc': 'application/msword',
            '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            '.xls': 'application/vnd.ms-excel',
            '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            '.csv': 'text/csv',
            '.ppt': 'application/vnd.ms-powerpoint',
            '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            '.txt': 'text/plain',
            '.rtf': 'application/rtf',
            '.png': 'image/png',
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.webp': 'image/webp',
            '.heic': 'image/heic',
            '.heif': 'image/heif',
            '.gif': 'image/gif',
            '.bmp': 'image/bmp',
            '.mp4': 'video/mp4',
            '.webm': 'video/webm',
            '.mov': 'video/quicktime',
            '.m4v': 'video/x-m4v',
            '.ogg': 'video/ogg',
            '.ogv': 'video/ogg',
            '.kml': 'application/vnd.google-earth.kml+xml',
            '.kmz': 'application/vnd.google-earth.kmz',
            '.zip': 'application/zip',
            '.rar': 'application/vnd.rar',
            '.7z': 'application/x-7z-compressed',
            '.dwg': 'application/acad',
            '.dxf': 'application/dxf',
        };
        const contentType = contentTypeByExt[ext] || 'application/octet-stream';
        const blob = await put(`${subfolder}/${finalFilename}`, file, {
            access: 'private',
            addRandomSuffix: false,
            contentType,
        });

        return NextResponse.json({
            success: true,
            fileUrl: blob.url,
            fileName: file.name,
            fileSize: file.size,
        });
    } catch (error: unknown) {
        console.error('File upload error:', error);
        return NextResponse.json({ error: 'Failed to upload file' }, { status: 500 });
    }
}
