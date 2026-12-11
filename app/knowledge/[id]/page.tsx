import dbConnect from '@/lib/db';
import KnowledgeResource from '@/models/KnowledgeResource';
import { notFound } from 'next/navigation';
import KnowledgeDetailClient from './KnowledgeDetailClient';
import type { KnowledgeItem } from '../KnowledgeClient';

export const dynamic = 'force-dynamic';

interface Props {
    params: Promise<{ id: string }>;
}

export default async function KnowledgeResourcePage({ params }: Props) {
    await dbConnect();
    const { id } = await params;
    if (!/^[0-9a-fA-F]{24}$/.test(id)) notFound();

    const doc = await KnowledgeResource.findById(id).lean();
    if (!doc) notFound();

    const item = JSON.parse(JSON.stringify(doc)) as KnowledgeItem;
    return <KnowledgeDetailClient item={item} />;
}
