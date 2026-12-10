import { notFound } from 'next/navigation';
import { ProviderScreen } from '@/components/organisms/provider-screen';

export function generateStaticParams() {
  return [{ provider: 'beszel' }, { provider: 'truenas' }];
}

type RouteProps = {
  params: Promise<{ provider: string }>;
  searchParams: Promise<{ profile?: string; widget?: string; from?: string }>;
};

export default async function Page({ params, searchParams }: RouteProps) {
  const { provider } = await params;
  if (provider !== 'beszel' && provider !== 'truenas') notFound();
  const { profile, widget, from } = await searchParams;
  const query = new URLSearchParams();
  if (typeof profile === 'string' && /^\d+$/.test(profile)) query.set('profile', profile);
  if (typeof widget === 'string' && /^\d+$/.test(widget)) {
    query.set('module', 'corebar');
    query.set('widget', widget);
  }
  const returnHref = from === 'marketplace' ? '/marketplace'
    : from === 'configure' || query.size ? `/?${query}` : '/settings';
  return <ProviderScreen provider={provider} returnHref={returnHref} />;
}
