'use client';

import { forwardRef, useState, type ComponentPropsWithoutRef, type FormEvent } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Activity, AppWindow, ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUpRight, Box, LoaderCircle, Puzzle, Search } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { bridgeApi, type ConfiguredWorkspace, type PackageKind, type StoreCatalog, type StoreStatus } from '@ultra-craft/api';
import { bridgeInvalidations, bridgeQueries, useBridgeMutation, useWorkspace } from '@ultra-craft/query';
import {
  Badge, Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
  Panel, Section, Tabs, TabsContent, TabsList, TabsTrigger, cn, cva,
} from '@ultra-craft/ui';
import { ChoiceField, ConfirmOperation, TextField, readText } from './secondary-controls';
import { marketplaceCopy as copy } from '@/constants/marketplace';

const styles = {
  root: cva('grid gap-5'),
  title: cva('text-page font-medium tracking-tight'),
  subtitle: cva('text-section font-medium tracking-tight'),
  name: cva('wrap-break-word font-medium'),
  help: cva('wrap-break-word text-sm text-muted-foreground'),
  error: cva('text-sm text-destructive'),
  notice: cva('text-sm text-success empty:sr-only'),
  grid: cva('grid gap-3 sm:grid-cols-2 xl:grid-cols-3'),
  card: cva('grid min-w-0 content-start gap-3 p-4'),
  package: cva('grid min-w-0 grid-rows-[auto_1fr_auto] gap-3 p-4'),
  packageTop: cva('flex min-w-0 items-start gap-3'),
  packageIntro: cva('grid min-w-0 flex-1 gap-0.5'),
  packageMeta: cva('flex min-w-0 flex-wrap items-center gap-1.5'),
  packageDescription: cva('line-clamp-3 wrap-break-word text-sm text-muted-foreground'),
  packageActions: cva('flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3'),
  packageBadges: cva('flex flex-wrap items-center gap-1.5'),
  iconTile: cva('grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-raised text-muted-foreground'),
  iconImage: cva('size-full object-contain'),
  icon: cva('size-5 shrink-0'),
  spinning: cva('motion-safe:animate-spin'),
  row: cva('grid min-w-0 gap-3 border-t border-border py-3'),
  inline: cva('flex flex-wrap items-center gap-2'),
  split: cva('flex flex-wrap items-center justify-between gap-3'),
  toolbar: cva('flex min-w-0 flex-wrap items-end justify-between gap-3'),
  filter: cva('flex items-center gap-1 rounded-md border border-border bg-surface p-1'),
  filterButton: cva('min-h-8 px-2.5', {
    variants: { selected: { true: 'bg-raised text-foreground', false: 'text-muted-foreground' } },
  }),
  search: cva('grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-2 sm:w-auto'),
  identity: cva('flex min-w-0 items-center gap-2'),
  identityIcon: cva('size-4 shrink-0 text-muted-foreground'),
  progress: cva('h-1.5 w-full appearance-none overflow-hidden rounded-full bg-raised accent-primary [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-raised [&::-webkit-progress-value]:bg-primary'),
  detailContent: cva('grid content-start gap-2'),
  preview: cva('h-auto max-w-full rounded-md border border-border object-contain'),
};

type CatalogItem = StoreCatalog['items'][number];
type Download = StoreStatus['downloads'][number];
type InstalledApp = Awaited<ReturnType<typeof bridgeApi.apps>>['apps'][number];

type MarketplaceScreenProps = ComponentPropsWithoutRef<'section'>;
type MarketplaceScreenRef = HTMLElement;

const MarketplaceScreen = forwardRef<MarketplaceScreenRef, MarketplaceScreenProps>((props, ref) => {
  // props
  const { className, ...rest } = props;

  // hooks
  const params = useSearchParams();
  const status = useQuery(bridgeQueries.storeStatus());
  const workspaceQuery = useWorkspace();
  const workspace = workspaceQuery.data?.configured ? workspaceQuery.data : null;
  const urlProfile = Number(params.get('profile'));
  const defaultTab = params.get('view') === 'installed' ? 'installed' : 'discover';

  // jsx
  return (
    <Section ref={ref} {...rest} className={cn(className)} innerClassName={cn(styles.root())}>
      <header>
        <h1 className={cn(styles.title())}>{copy.marketplace}</h1>
        <p className={cn(styles.help())}>{copy.discoverAppsAndPluginsThen}</p>
      </header>
      {status.error && <p role="alert" className={cn(styles.error())}>{status.error.message}</p>}
      <Tabs defaultValue={defaultTab}>
        <TabsList aria-label="Marketplace views">
          <TabsTrigger value="discover">{copy.discover}</TabsTrigger>
          <TabsTrigger value="installed">{copy.installedAndDownloaded}</TabsTrigger>
        </TabsList>
        <TabsContent value="discover"><Discover status={status.data} /></TabsContent>
        <TabsContent value="installed"><Library workspace={workspace} status={status.data} initialProfile={urlProfile} refetchStatus={() => { void status.refetch(); }} /></TabsContent>
      </Tabs>
    </Section>
  );
});
MarketplaceScreen.displayName = 'MarketplaceScreen';

function Discover({ status }: { status?: StoreStatus }) {
  const [kind, setKind] = useState<PackageKind>('app');
  const [draftSearch, setDraftSearch] = useState('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState('');
  const catalog = useQuery(bridgeQueries.storeCatalog({ kind, keyword, page }));
  const download = useBridgeMutation((item: CatalogItem) => bridgeApi.storeAction('download', {
    kind: item.kind, id: item.id, sha256: item.sha256,
  }), [bridgeQueries.storeStatus().queryKey]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = draftSearch.trim();
    if (next === keyword && page === 1) void catalog.refetch();
    setKeyword(next);
    setPage(1);
  }

  return (
    <div className={cn(styles.root())}>
      <div className={cn(styles.toolbar())}>
        <div role="group" aria-label={copy.packageType} className={cn(styles.filter())}>
          <Button variant="ghost" className={cn(styles.filterButton({ selected: kind === 'app' }))} aria-pressed={kind === 'app'} onClick={() => { setKind('app'); setPage(1); }}><AppWindow aria-hidden="true" />{copy.apps}</Button>
          <Button variant="ghost" className={cn(styles.filterButton({ selected: kind === 'plugin' }))} aria-pressed={kind === 'plugin'} onClick={() => { setKind('plugin'); setPage(1); }}><Puzzle aria-hidden="true" />{copy.plugins}</Button>
        </div>
        <form className={cn(styles.search())} onSubmit={search}>
          <TextField label={copy.searchMarketplace} value={draftSearch} maxLength={100} type="search" onChange={(event) => setDraftSearch(event.target.value)} />
          <Button type="submit" variant="secondary" disabled={catalog.isFetching}><Search aria-hidden="true" />{copy.search}</Button>
        </form>
      </div>
      {catalog.isFetching && <p role="status" className={cn(styles.help())}>{copy.loadingTheVendorCatalog}</p>}
      {catalog.error && <p role="alert" className={cn(styles.error())}>{catalog.error.message}</p>}
      <p role="status" className={cn(styles.notice())}>{notice}</p>
      {download.error && <p role="alert" className={cn(styles.error())}>{download.error.message}</p>}
      <div className={cn(styles.grid())}>
        {catalog.data?.items.map((item) => {
          const saved = status?.downloads.find((entry) => entry.kind === item.kind && entry.id === item.id && entry.sha256 === item.sha256);
          const registered = item.kind === 'plugin' && status?.plugins.some((plugin) => plugin.identifier === item.id && plugin.versionCode === item.versionCode);
          const downloading = download.isPending && download.variables?.id === item.id && download.variables.kind === item.kind;
          const Icon = item.kind === 'app' ? AppWindow : Puzzle;
          const hasDetails = item.description || item.changeLog || item.previews.length > 0;
          return (
            <Panel key={item.id} className={cn(styles.package())}>
              <div className={cn(styles.packageTop())}>
                <div className={cn(styles.iconTile())}>
                  {item.icon
                    ? <Image unoptimized src={item.icon} alt="" width={44} height={44} className={cn(styles.iconImage())} />
                    : <Icon aria-hidden="true" className={cn(styles.icon())} />}
                </div>
                <div className={cn(styles.packageIntro())}>
                  <h2 className={cn(styles.name())}>{item.name}</h2>
                  <div className={cn(styles.packageMeta())}>
                    <span className={cn(styles.help())}>{[item.versionName, item.author].filter(Boolean).join(' · ')}</span>
                  </div>
                </div>
              </div>
              <div className={cn(styles.detailContent())}>
                {item.description && <p className={cn(styles.packageDescription())}>{item.description}</p>}
                {(saved || registered || item.official) && <div className={cn(styles.packageBadges())}>
                  {(saved || registered) && <Badge variant="success">{registered ? copy.registered : copy.downloaded}</Badge>}
                  {item.official && <Badge variant="secondary">{copy.officialVendorPackage}</Badge>}
                </div>}
                {typeof saved?.support?.reason === 'string' && <p className={cn(styles.help())}>{saved.support.reason}</p>}
              </div>
              <div className={cn(styles.packageActions())}>
                <Button variant="secondary" disabled={Boolean(saved) || download.isPending} onClick={() => {
                  setNotice('');
                  download.mutate(item, { onSuccess: () => setNotice(copy.downloadVerified(item.name)) });
                }}>{downloading ? <LoaderCircle className={cn(styles.spinning())} aria-hidden="true" /> : <ArrowDownToLine aria-hidden="true" />}{downloading ? copy.downloading : saved ? copy.downloaded : copy.download}</Button>
                {hasDetails && <Dialog>
                  <DialogTrigger asChild><Button variant="ghost" aria-label={copy.detailsFor(item.name)}>{copy.packageDetails}<ArrowUpRight aria-hidden="true" /></Button></DialogTrigger>
                  <DialogContent>
                    <DialogHeader><DialogTitle>{item.name}</DialogTitle><DialogDescription>{item.description || copy.packageDetails}</DialogDescription></DialogHeader>
                    {item.changeLog && <p className={cn(styles.help())}>{item.changeLog}</p>}
                    {item.previews.map((source, index) => <Image key={source} unoptimized src={source} alt={copy.previewFor(item.name, index + 1)} width={640} height={320} className={cn(styles.preview())} />)}
                  </DialogContent>
                </Dialog>}
              </div>
            </Panel>
          );
        })}
      </div>
      {catalog.data?.items.length === 0 && <p className={cn(styles.help())}>{copy.noMatchingPackages}</p>}
      {catalog.data && <div className={cn(styles.inline())}>
        <Button variant="secondary" disabled={page <= 1 || catalog.isFetching} onClick={() => setPage(page - 1)}><ArrowLeft aria-hidden="true" />{copy.previous}</Button>
        <span className={cn(styles.help())}>{copy.page}{page}</span>
        <Button variant="secondary" disabled={page * 20 >= catalog.data.total || catalog.isFetching} onClick={() => setPage(page + 1)}>{copy.next}<ArrowRight aria-hidden="true" /></Button>
      </div>}
    </div>
  );
}

function Library({ workspace, status, initialProfile, refetchStatus }: { workspace: ConfiguredWorkspace | null; status?: StoreStatus; initialProfile: number; refetchStatus: () => void }) {
  const [selected, setSelected] = useState(initialProfile);
  const [readApps, setReadApps] = useState(false);
  const [notice, setNotice] = useState('');
  const [requestedInstall, setRequestedInstall] = useState('');
  const [handoff, setHandoff] = useState<{ application: string; url: string } | null>(null);
  const active = status?.active === true;
  const installedInView = requestedInstall !== '' && status?.job?.packageName === requestedInstall && status.job.state === 'installed';
  const apps = useQuery({ ...bridgeQueries.apps(), enabled: (readApps || installedInView) && !active && Boolean(workspace) });
  const profiles = workspace?.project.profiles ?? [];
  const profile = profiles.find((entry) => entry.id === selected) ?? profiles.find((entry) => entry.preferred) ?? profiles[0];
  const layout = workspace?.layout.find((entry) => entry.profileId === profile?.id);
  const canPlace = Boolean(workspace && profile && layout?.canAdd && workspace.phase === 'ready' && !workspace.sourceChanged);
  const observedState = readText(status?.job?.observed?.status);
  const unresolved = status?.job?.state === 'uncertain' && !['INSTALLED', 'NOT_INSTALLED'].includes(observedState);

  const operation = useBridgeMutation(
    (request: { action: 'install'; entry: Download } | { action: 'uninstall'; app: InstalledApp } | { action: 'inspect' }
      | { action: 'register'; entry: Download; replace: boolean; revision: string }) => {
      switch (request.action) {
        case 'install': return bridgeApi.storeAction('install', { id: request.entry.id, sha256: request.entry.sha256, confirm: true });
        case 'uninstall': return bridgeApi.storeAction('uninstall', { id: request.app.application, confirm: true });
        case 'inspect': return bridgeApi.storeAction('inspect', {});
        case 'register': return bridgeApi.storeAction('register', {
          id: request.entry.id, sha256: request.entry.sha256, revision: request.revision,
          ...(request.replace ? { replace: true, confirm: true } : { replace: false }),
        });
      }
    },
    bridgeInvalidations.store,
  );
  const placement = useBridgeMutation(
    (request: { action: 'app'; application: string } | { action: 'plugin'; identifier: string; buttonId: string } | { action: 'remove'; identifier: string }) => {
      if (!workspace || !profile) throw new Error(copy.selectAProfile);
      switch (request.action) {
        case 'app': return bridgeApi.workspaceAction('add-app', { revision: workspace.revision, profileId: profile.id, application: request.application });
        case 'plugin': return bridgeApi.workspaceAction('add-plugin', { revision: workspace.revision, profileId: profile.id, identifier: request.identifier, buttonId: request.buttonId });
        case 'remove': return bridgeApi.workspaceAction('remove-plugin', { revision: workspace.revision, identifier: request.identifier, confirm: true });
      }
    },
    bridgeInvalidations.workspace,
  );
  const open = useBridgeMutation((application: string) => bridgeApi.openApp(application), []);
  const busy = operation.isPending || placement.isPending || open.isPending;

  return (
    <div className={cn(styles.root())}>
      <p role="status" className={cn(styles.notice())}>{notice}</p>
      {operation.error && <p role="alert" className={cn(styles.error())}>{operation.error.message}</p>}
      {placement.error && <p role="alert" className={cn(styles.error())}>{placement.error.message}</p>}
      {open.error && <p role="alert" className={cn(styles.error())}>{open.error.message}</p>}
      <Panel className={cn(styles.card())}>
        <div className={cn(styles.split())}>
          <h2 className={cn(styles.identity(), styles.subtitle())}><Activity className={cn(styles.identityIcon())} aria-hidden="true" />{copy.deviceOperation}</h2>
          <div className={cn(styles.inline())}>
            <Button variant="secondary" onClick={refetchStatus}>{copy.refreshStatus}</Button>
            {status?.job && <Button variant="secondary" disabled={active || busy} onClick={() => operation.mutate({ action: 'inspect' })}>{copy.checkDeviceStatus}</Button>}
          </div>
        </div>
        {status?.job ? <div className={cn(styles.detailContent())}>
          <div role="status" className={cn(styles.inline())}>
            <Badge variant={unresolved ? 'warning' : 'secondary'}>{status.job.state}</Badge>
            {typeof status.job.progress === 'number' && <span className={cn(styles.help())}>{status.job.progress}%</span>}
            <span className={cn(styles.help())}>{status.job.message}</span>
            {status.job.observed && <span className={cn(styles.help())}>{[readText(status.job.observed.status), readText(status.job.observed.versionName)].filter(Boolean).join(' · ')}</span>}
          </div>
          {typeof status.job.progress === 'number' && <progress aria-label={copy.operationProgress} max={100} value={status.job.progress} className={cn(styles.progress())} />}
        </div> : <p className={cn(styles.help())}>{copy.noRecentAppOperation}</p>}
      </Panel>
      <Panel className={cn(styles.card())}>
        <div className={cn(styles.split())}>
          <h2 className={cn(styles.identity(), styles.subtitle())}><AppWindow className={cn(styles.identityIcon())} aria-hidden="true" />{copy.installedCorebarApps}</h2>
          <Button variant="secondary" disabled={!workspace || active || apps.isFetching} onClick={() => { if (readApps) void apps.refetch(); else setReadApps(true); }}>{copy.readInstalledApps}</Button>
        </div>
        {profile && <ChoiceField label={copy.profileForNewPlacements} options={profiles.map((entry) => ({ value: String(entry.id), label: entry.name }))} value={String(profile.id)} disabled={busy} onChange={(event) => setSelected(Number(event.target.value))} />}
        {initialProfile > 0 && profile && <div className={cn(styles.inline())}><Button asChild variant="secondary"><Link href={`/?profile=${profile.id}`}>{copy.returnToProfile}</Link></Button></div>}
        {profile && !canPlace && <p className={cn(styles.help())}>{copy.thisProfileCannotAcceptAnother}</p>}
        {apps.error && <p role="alert" className={cn(styles.error())}>{apps.error.message}</p>}
        {apps.data?.apps.length === 0 && <p className={cn(styles.help())}>{copy.noInstalledAppEntriesWere}</p>}
        {apps.data?.apps.map((app) => (
          <div key={app.application} className={cn(styles.row())}>
            <div className={cn(styles.inline())}>
              <h3 className={cn(styles.name())}>{app.appName}</h3>
              {app.versionName && <span className={cn(styles.help())}>{app.versionName}</span>}
              {app.systemApp && <Badge variant="secondary">{copy.systemApp}</Badge>}
            </div>
            {!app.allowProfile && <p className={cn(styles.help())}>{copy.thisAppHasNoLauncher}</p>}
            <div className={cn(styles.inline())}>
              {app.configurable && <Button variant="secondary" disabled={busy || active} onClick={() => {
                setNotice('');
                setHandoff(null);
                open.mutate(app.application, { onSuccess: (result) => {
                  if ('url' in result) {
                    setHandoff({ application: app.application, url: result.url });
                    setNotice(copy.configurationReady);
                  } else {
                    setNotice(copy.configurationOpenedInTheMac);
                  }
                } });
              }}>{app.configLabel || copy.openConfiguration}</Button>}
              {handoff?.application === app.application && <Button variant="secondary" asChild>
                <a href={handoff.url} target="_blank" rel="noreferrer noopener" onClick={() => setHandoff(null)}>{copy.openInBrowser}</a>
              </Button>}
              {app.supported && app.allowProfile && <Button variant="secondary" disabled={busy || active || !canPlace || profile?.widgets.some((widget) => widget.application === app.application || (widget.nativeType === 'APPS' && widget.name === app.appName))} onClick={() => placement.mutate({ action: 'app', application: app.application }, { onSuccess: () => setNotice(copy.appAddedToTheProfile) })}>{copy.addToProfile}</Button>}
              {app.systemApp === false && app.isScreensaver === false && <ConfirmOperation label={copy.uninstallApp} variant="destructive" explanation={`Remove ${app.appName} from CoreBAR. This may erase app data that configuration exports cannot restore.`} disabled={busy || active || unresolved} onConfirm={() => operation.mutateAsync({ action: 'uninstall', app })} />}
            </div>
          </div>
        ))}
      </Panel>
      <Panel className={cn(styles.card())}>
        <h2 className={cn(styles.identity(), styles.subtitle())}><Box className={cn(styles.identityIcon())} aria-hidden="true" />{copy.downloadedPackages}</h2>
        {!status?.downloads.length && <p className={cn(styles.help())}>{copy.packagesDownloadedFromDiscoverAppear}</p>}
        {status?.downloads.map((entry) => {
          const existing = status.plugins.find((plugin) => plugin.identifier === entry.id);
          const canRegister = workspace?.phase === 'ready' && !workspace.sourceChanged && entry.support?.supported === true;
          const canUpdate = existing?.versionCode != null && entry.versionCode > existing.versionCode;
          return (
            <div key={`${entry.kind}:${entry.id}`} className={cn(styles.row())}>
              <div className={cn(styles.inline())}><h3 className={cn(styles.name())}>{entry.name}</h3><span className={cn(styles.help())}>{entry.versionName}</span></div>
              {typeof entry.support?.reason === 'string' && <p className={cn(styles.help())}>{entry.support.reason}</p>}
              <div className={cn(styles.inline())}>
                {entry.kind === 'app' ? <ConfirmOperation label={copy.installOnCorebar} explanation={`Install ${entry.name} ${entry.versionName} on the paired CoreBAR. CoreBAR downloads its vendor copy.`} disabled={busy || active || unresolved || !workspace} onConfirm={async () => {
                  await operation.mutateAsync({ action: 'install', entry });
                  setRequestedInstall(entry.id);
                }} />
                  : entry.support?.supported === true ? existing && !canUpdate ? <Badge variant="success">{copy.registered}</Badge> : (
                    <ConfirmOperation label={existing ? copy.updateTemplate : copy.registerPlugin} explanation={existing ? copy.updateTheLocalTemplateExisting : copy.addThisVerifiedPluginTemplate} disabled={busy || active || !canRegister} onConfirm={() => operation.mutateAsync({ action: 'register', entry, replace: Boolean(existing), revision: workspace?.revision ?? '' })} />
                  ) : <Badge variant="secondary">{copy.unsupportedTemplate}</Badge>}
              </div>
            </div>
          );
        })}
      </Panel>
      <Panel className={cn(styles.card())}>
        <h2 className={cn(styles.identity(), styles.subtitle())}><Puzzle className={cn(styles.identityIcon())} aria-hidden="true" />{copy.pluginTemplates}</h2>
        {status?.plugins.length === 0 && <p className={cn(styles.help())}>{copy.noPluginTemplatesRegistered}</p>}
        {status?.plugins.map((plugin) => (
          <div key={plugin.identifier} className={cn(styles.row())}>
            <h3 className={cn(styles.name())}>{plugin.name}</h3>
            {plugin.buttons.map((button, index) => {
              const buttonId = readText(button.id);
              return <div key={buttonId || index} className={cn(styles.split())}>
                <div>
                  <span>{readText(button.name, copy.importedButton)}</span>
                  <p className={cn(styles.help())}>{button.requiresUsb === true ? copy.requiresAUsbHost : readText(button.reason)}</p>
                </div>
                <Button variant="secondary" disabled={busy || active || !canPlace || button.supported !== true || !buttonId} onClick={() => placement.mutate({ action: 'plugin', identifier: plugin.identifier, buttonId }, { onSuccess: () => setNotice(copy.pluginButtonAddedToThe) })}>{copy.addToProfile}</Button>
              </div>;
            })}
            <div className={cn(styles.inline())}><ConfirmOperation label={copy.removeTemplate} explanation={copy.removeThisUnusedLocalTemplate} disabled={busy || active || !workspace || !profile} onConfirm={() => placement.mutateAsync({ action: 'remove', identifier: plugin.identifier })} /></div>
          </div>
        ))}
      </Panel>
      <Panel className={cn(styles.card())}>
        <h2 className={cn(styles.subtitle())}>{copy.telemetryProviders}</h2>
        <div className={cn(styles.inline())}>
          <Button asChild variant="secondary"><Link href="/providers/beszel?from=marketplace">{copy.beszelConnectionSettings}</Link></Button>
          <Button asChild variant="secondary"><Link href="/providers/truenas?from=marketplace">{copy.truenasConnectionSettings}</Link></Button>
        </div>
      </Panel>
    </div>
  );
}

export { MarketplaceScreen };
export type { MarketplaceScreenProps, MarketplaceScreenRef };
