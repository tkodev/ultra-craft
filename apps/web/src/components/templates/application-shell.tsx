'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { forwardRef, useEffect, useRef, useState, type HTMLAttributes } from 'react';
import { Activity, Box, Layers2, Monitor, Settings2, ShoppingBag, SlidersHorizontal, ArrowUpRight } from 'lucide-react';
import { useWorkspace, useDevice } from '@ultra-craft/query';
import { Badge, Button, Select, cn, cva } from '@ultra-craft/ui';
import { deviceConnectionStates } from '@/constants/devices';
import { navigation, copy } from '@/constants/application';
import { useSelection } from '@/hooks/use-selection';
import { useQuery } from '@tanstack/react-query';
import { readRuntime, SessionControl } from '@/providers/access-gate';
import { ReviewDialog } from '@/components/organisms/review-dialog';

const styles = {
  root: cva('min-h-screen bg-background font-sans text-foreground lg:grid lg:grid-cols-[200px_minmax(0,1fr)]'),
  sidebar: cva('border-b border-border/60 bg-surface/60 px-4 py-3 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:border-r lg:border-b-0 lg:px-3 lg:py-5'),
  brand: cva('flex min-h-11 items-center gap-2.5 px-2 text-lg font-medium tracking-tight'),
  mark: cva('size-5 text-foreground'),
  nav: cva('mt-3 flex gap-1 overflow-x-auto lg:mt-8 lg:flex-col lg:gap-1'),
  navItem: cva('focus-ring flex min-h-11 shrink-0 items-center gap-3 rounded-lg border px-3 py-2 text-sm transition-colors lg:min-h-10', { variants: { active: { true: 'border-border bg-raised text-foreground', false: 'border-transparent text-muted-foreground hover:bg-raised/60 hover:text-foreground' } } }),
  icon: cva('size-4 shrink-0'),
  sidebarFooter: cva('mt-auto hidden space-y-1 border-t border-border/60 px-2 pt-4 text-xs text-muted-foreground lg:block'),
  footerLink: cva('focus-ring flex min-h-10 items-center justify-between gap-2 rounded-md hover:text-foreground'),
  body: cva('min-w-0'),
  header: cva('flex flex-wrap items-center gap-3 border-b border-border/60 bg-background/95 px-4 py-3 sm:px-6'),
  pill: cva('min-h-9 pointer-coarse:min-h-11'),
  context: cva('grid min-w-0 basis-full grid-cols-[auto_minmax(0,1fr)] items-end gap-3 sm:flex sm:flex-wrap sm:items-center sm:gap-x-5 md:basis-auto md:flex-1'),
  picker: cva('w-full sm:w-44'),
  profileContext: cva('grid w-full gap-x-3 gap-y-1.5 sm:w-auto sm:grid-cols-[auto_auto] sm:items-center'),
  profileLabel: cva('text-xs text-muted-foreground'),
  device: cva('focus-ring flex w-11 items-center justify-center gap-2 rounded-lg border border-border bg-surface px-3 text-xs text-muted-foreground hover:bg-raised hover:text-foreground sm:w-auto'),
  deviceName: cva('hidden sm:inline'),
  status: cva('hidden xl:inline-flex'),
  main: cva('min-w-0 px-4 py-5 sm:px-6 lg:py-6'),
  skip: cva('focus-ring fixed left-4 top-4 z-50 -translate-y-24 rounded-md bg-primary p-3 text-primary-foreground focus:translate-y-0'),
};
const icons = { configure: SlidersHorizontal, profiles: Layers2, devices: Monitor, automations: Activity, marketplace: ShoppingBag, settings: Settings2 };
type ApplicationShellRef = HTMLDivElement;
type ApplicationShellProps = HTMLAttributes<ApplicationShellRef>;

const ApplicationShell = forwardRef<ApplicationShellRef, ApplicationShellProps>((props, ref) => {
  // props
  const { children, className, ...rest } = props;
  // hooks
  const pathname = usePathname();
  const navigationRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = navigationRef.current;
    const selected = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !selected || nav.scrollWidth <= nav.clientWidth) return;
    const bounds = nav.getBoundingClientRect();
    const item = selected.getBoundingClientRect();
    if (item.left < bounds.left) nav.scrollLeft -= bounds.left - item.left;
    else if (item.right > bounds.right) nav.scrollLeft += item.right - bounds.right;
  }, [pathname]);
  const { params, select } = useSelection();
  const runtime = useQuery({ queryKey: ['runtime'], queryFn: readRuntime });
  const workspace = useWorkspace();
  const device = useDevice();
  const [review, setReview] = useState(false);
  // render vars
  const view = workspace.data?.configured ? workspace.data : null;
  const profiles = view?.project.profiles ?? [];
  const selected = profiles.find((profile) => String(profile.id) === params.get('profile')) ?? profiles.find((profile) => profile.preferred) ?? profiles[0];
  // jsx
  return <div ref={ref} className={cn(styles.root(), className)} {...rest}>
    <a href="#workspace" className={cn(styles.skip())}>{copy.skip}</a>
    <aside className={cn(styles.sidebar())}>
      <Link href="/" className={cn(styles.brand())}><Box className={cn(styles.mark())} aria-hidden="true" />{copy.brand}</Link>
      <nav ref={navigationRef} aria-label={copy.navigation} className={cn(styles.nav())}>{navigation.map((item) => {
        const Icon = icons[item.icon];
        return <Link key={item.href} href={`${item.href}${params.get('profile') ? `?profile=${encodeURIComponent(params.get('profile')!)}` : ''}`} aria-current={pathname === item.href ? 'page' : undefined} className={cn(styles.navItem({ active: pathname === item.href }))}><Icon aria-hidden="true" className={cn(styles.icon())} />{item.label}</Link>;
      })}</nav>
      <div className={cn(styles.sidebarFooter())}>{runtime.data?.mode === 'docker' ? copy.hosted : copy.local}<Link href="/styleguide" className={cn(styles.footerLink())}>{copy.styleguide}<ArrowUpRight className={cn(styles.icon())} aria-hidden="true" /></Link></div>
    </aside>
    <div className={cn(styles.body())}>
      <header className={cn(styles.header())}>
        <div className={cn(styles.context())}>
          <Link href="/devices" aria-label={copy.device} className={cn(styles.pill(), styles.device())}><Monitor className={cn(styles.icon())} aria-hidden="true" /><span className={cn(styles.deviceName())}>{device.data?.host || copy.noDevice}</span></Link>
          <Badge variant="secondary" className={cn(styles.pill(), styles.status())}>{deviceConnectionStates.get(device.data?.state ?? 'unchecked')?.label ?? copy.unchecked}</Badge>
          <div className={cn(styles.profileContext())}><label htmlFor="editing-profile" className={cn(styles.profileLabel())}>{copy.profile}</label>
          <Select id="editing-profile" className={cn(styles.pill(), styles.picker())} value={selected?.id ?? ''} disabled={!profiles.length} onChange={(event) => select({ profile: event.target.value, widget: null })}>
            {!profiles.length && <option value="">{copy.noProfile}</option>}
            {profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
          </Select></div>
        </div>
        <SessionControl /><Badge role="status" aria-live="polite" variant={view?.dirty ? 'warning' : 'secondary'} className={cn(styles.pill())}>{view ? (view.dirty ? copy.draft : copy.saved) : copy.noProfile}</Badge>
        <Button className={cn(styles.pill())} onClick={() => setReview(true)} disabled={!view}>{copy.review}</Button>
      </header>
      <main id="workspace" tabIndex={-1} className={cn(styles.main())}>{children}</main>
    </div>
    {view && <ReviewDialog view={view} selectedProfileId={selected?.id} open={review} onOpenChange={setReview} />}
  </div>;
});
ApplicationShell.displayName = 'ApplicationShell';
export { ApplicationShell };
export type { ApplicationShellProps, ApplicationShellRef };
