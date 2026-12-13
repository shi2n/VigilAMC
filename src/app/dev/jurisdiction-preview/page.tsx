import { notFound } from 'next/navigation';
import { JurisdictionPreview } from './preview';

export const dynamic = 'force-dynamic';

export default function JurisdictionPreviewPage({
  searchParams,
}: {
  searchParams?: { part?: string };
}) {
  if (process.env.NODE_ENV === 'production') notFound();
  return <JurisdictionPreview part={searchParams?.part || 'all'} />;
}
