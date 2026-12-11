import { NextRequest, NextResponse } from 'next/server';
import { del } from '@vercel/blob';
import dbConnect from '@/lib/db';
import KnowledgeResource, { KNOWLEDGE_CATEGORIES, type KnowledgeCategory } from '@/models/KnowledgeResource';
import { auth } from '@/auth';
import { isAdminSession } from '@/lib/accessServer';
import { youtubeVideoId } from '@/lib/youtube';

function normalizeCategory(value: unknown, kind: 'document' | 'video'): KnowledgeCategory {
  if (kind === 'video') return 'Other';
  const raw = String(value || '');
  return (KNOWLEDGE_CATEGORIES as readonly string[]).includes(raw)
    ? (raw as KnowledgeCategory)
    : 'Document';
}

function normalizeTags(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((t) => String(t).trim()).filter(Boolean).slice(0, 20);
  }
  return String(value || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 20);
}

function normalizeFiles(value: unknown): { url: string; name: string; size?: number; contentType?: string }[] {
  if (!Array.isArray(value)) return [];
  const files: { url: string; name: string; size?: number; contentType?: string }[] = [];
  for (const entry of value) {
    const record = (entry || {}) as Record<string, unknown>;
    const url = String(record.url || '').trim();
    const name = String(record.name || '').trim();
    if (!/^https?:\/\//i.test(url) || !name) continue;
    const size = Number(record.size) || 0;
    const contentType = String(record.contentType || '').trim();
    files.push({
      url,
      name: name.slice(0, 200),
      ...(size > 0 ? { size } : {}),
      ...(contentType ? { contentType } : {}),
    });
    if (files.length >= 20) break;
  }
  return files;
}

async function canManage(session: unknown, createdBy: string): Promise<boolean> {
  const uid = (session as { user?: { id?: string } } | null | undefined)?.user?.id;
  if (!uid) return false;
  if (uid === createdBy) return true;
  return isAdminSession(session);
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const uid = (session?.user as { id?: string } | undefined)?.id;
  if (!uid) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  try {
    await dbConnect();
    const { id } = await params;
    const existing = await KnowledgeResource.findById(id);
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Knowledge resource not found' }, { status: 404 });
    }
    if (!(await canManage(session, existing.createdBy))) {
      return NextResponse.json({ success: false, error: 'You can only edit your own uploads' }, { status: 403 });
    }

    const body = await req.json();
    const title = String(body?.title || '').trim();
    if (!title) {
      return NextResponse.json({ success: false, error: 'Title is required' }, { status: 400 });
    }

    const rawVideoUrl = String(body?.videoUrl || '').trim();
    const files = normalizeFiles(body?.files);

    // Backward compatibility: accept the old single-file payload shape.
    if (files.length === 0) {
      const legacyUrl = String(body?.fileUrl || '').trim();
      const legacyName = String(body?.fileName || '').trim();
      if (legacyUrl && legacyName) {
        files.push({
          url: legacyUrl,
          name: legacyName,
          size: Number(body?.fileSize) || undefined,
        });
      }
    }

    if (rawVideoUrl && !youtubeVideoId(rawVideoUrl)) {
      return NextResponse.json({ success: false, error: 'Please enter a valid YouTube video link' }, { status: 400 });
    }

    const hasFiles = files.length > 0;
    if (!hasFiles && !rawVideoUrl) {
      return NextResponse.json({ success: false, error: 'Please upload at least one file or add a YouTube link' }, { status: 400 });
    }

    const kind = hasFiles ? 'document' : 'video';
    const primary = files[0];

    const previousUrls = new Set<string>();
    (existing.files || []).forEach((file: { url?: string }) => {
      if (file?.url) previousUrls.add(file.url);
    });
    if (existing.fileUrl) previousUrls.add(existing.fileUrl);

    const update: Record<string, unknown> = {
      title: title.slice(0, 200),
      description: String(body?.description || '').trim(),
      kind,
      category: normalizeCategory(body?.category, kind),
      files: hasFiles ? files : [],
      tags: normalizeTags(body?.tags),
    };
    const unset: Record<string, ''> = {};

    if (hasFiles) {
      update.fileUrl = primary.url;
      update.fileName = primary.name;
      if (primary.size) update.fileSize = primary.size; else unset.fileSize = '';
    } else {
      unset.fileUrl = '';
      unset.fileName = '';
      unset.fileSize = '';
    }
    if (rawVideoUrl) update.videoUrl = rawVideoUrl; else unset.videoUrl = '';

    const updated = await KnowledgeResource.findByIdAndUpdate(
      id,
      { $set: update, ...(Object.keys(unset).length > 0 ? { $unset: unset } : {}) },
      { new: true }
    ).lean();
    if (!updated) {
      return NextResponse.json({ success: false, error: 'Knowledge resource not found' }, { status: 404 });
    }

    // Attachments that are no longer referenced — clean them up.
    const nextUrls = new Set(files.map((file) => file.url));
    for (const previousUrl of previousUrls) {
      if (nextUrls.has(previousUrl) || !previousUrl.includes('.blob.vercel-storage.com')) continue;
      try {
        await del(previousUrl);
      } catch (err) {
        console.warn('Failed to delete replaced file from Vercel Blob:', err);
      }
    }

    return NextResponse.json({ success: true, data: updated });
  } catch (error: unknown) {
    console.error('Failed to update knowledge resource:', error);
    return NextResponse.json({ success: false, error: 'Failed to update knowledge resource' }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const uid = (session?.user as { id?: string } | undefined)?.id;
  if (!uid) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  try {
    await dbConnect();
    const { id } = await params;
    const existing = await KnowledgeResource.findById(id);
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Knowledge resource not found' }, { status: 404 });
    }
    if (!(await canManage(session, existing.createdBy))) {
      return NextResponse.json({ success: false, error: 'You can only delete your own uploads' }, { status: 403 });
    }

    const urlsToDelete = new Set<string>();
    (existing.files || []).forEach((file: { url?: string }) => {
      if (file?.url) urlsToDelete.add(file.url);
    });
    if (existing.fileUrl) urlsToDelete.add(existing.fileUrl);

    for (const url of urlsToDelete) {
      if (!url.includes('.blob.vercel-storage.com')) continue;
      try {
        await del(url);
      } catch (err) {
        console.warn('Failed to delete file from Vercel Blob:', err);
      }
    }

    await KnowledgeResource.findByIdAndDelete(id);
    return NextResponse.json({ success: true, message: 'Knowledge resource deleted successfully' });
  } catch (error: unknown) {
    console.error('Failed to delete knowledge resource:', error);
    return NextResponse.json({ success: false, error: 'Failed to delete knowledge resource' }, { status: 500 });
  }
}
