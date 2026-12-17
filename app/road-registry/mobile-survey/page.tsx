import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default function MobileSurveyRedirectPage() {
    redirect('/road-registry/new');
}
