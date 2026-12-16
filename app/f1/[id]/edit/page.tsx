import { notFound, redirect } from 'next/navigation';
import { auth } from '@/auth';
import { canAccessModuleServer } from '@/lib/accessServer';
import dbConnect from '@/lib/db';
import F1Form from '@/components/F1Form';
import F1 from '@/models/F1';

export default async function EditF1Page({ params }: { params: Promise<{ id: string }> }) {
    const session = await auth();
    if (!session?.user) redirect('/login');
    if (!(await canAccessModuleServer(session, 'f1'))) redirect('/f1');

    const { id } = await params;
    await dbConnect();
    const record = await F1.findById(id).lean();
    if (!record) notFound();

    return (
        <F1Form
            isEditing
            initialData={JSON.parse(JSON.stringify({
                ...record,
                _id: record._id.toString(),
                importedAt: new Date(record.importedAt).toISOString(),
                createdAt: new Date(record.createdAt).toISOString(),
                updatedAt: new Date(record.updatedAt).toISOString(),
            }))}
        />
    );
}
