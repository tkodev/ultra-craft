import { notFound } from 'next/navigation';
import { SecondaryScreen } from '@/components/organisms/secondary-screen';
export function generateStaticParams() { return ['automations', 'marketplace', 'settings'].map((section) => ({ section })); }
export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (section !== 'automations' && section !== 'marketplace' && section !== 'settings') notFound();
  return <SecondaryScreen section={section} />;
}
