import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { canAccessModuleServer } from '@/lib/accessServer';
import F1Form from '@/components/F1Form';

export default async function NewF1Page() {
    const session = await auth();
    if (!session?.user) redirect('/login');
    if (!(await canAccessModuleServer(session, 'f1'))) redirect('/f1');
    return <F1Form />;
}
