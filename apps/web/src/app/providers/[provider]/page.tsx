import { notFound } from 'next/navigation';
import { ProviderScreen } from '@/components/organisms/provider-screen';

export function generateStaticParams() {
  return [{ provider: 'truenas' }];
}

type RouteProps = { params: Promise<{ provider: string }> };

export default async function Page({ params }: RouteProps) {
  const { provider } = await params;
  if (provider !== 'truenas') notFound();
  return <ProviderScreen />;
}
