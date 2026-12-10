'use client';

import { useState } from 'react';
import { bridgeApi, type ConfiguredWorkspace, type Module, type Profile } from '@ultra-craft/api';
import { bridgeInvalidations, useBridgeMutation } from '@ultra-craft/query';
import { Button, Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, cn, cva } from '@ultra-craft/ui';
import { moduleCopy as copy } from '@/constants/modules';
import { records, text } from '@/utils/records';
import { CheckField } from './secondary-controls';

const styles = {
  results: cva('grid max-h-64 gap-1 overflow-y-auto'),
  note: cva('text-sm text-muted-foreground'),
  error: cva('text-sm text-destructive'),
};

type Props = {
  view: ConfiguredWorkspace;
  profile: Profile;
  modules: Module[];
  disabled: boolean;
  onClose: () => void;
  onFocusReturn: () => void;
  onAdded: (moduleId?: number) => void;
};

export function ModuleDiscovery({ view, profile, modules, disabled, onClose, onFocusReturn, onAdded }: Props) {
  // hooks
  const [selected, setSelected] = useState<string[]>([]);
  const [needsStop, setNeedsStop] = useState(false);
  const scan = useBridgeMutation((input: { operation: 'discover-wired' | 'stop-discovery'; revision: string }) => bridgeApi.prepareModule(input), []);
  const add = useBridgeMutation(({ identities, revision }: { identities: string[]; revision: string }) => bridgeApi.prepareModule({
    operation: 'add-discovered-wired', revision, profileId: profile.id, identities, confirmLocal: true,
  }), bridgeInvalidations.workspace);

  // render vars
  const scanRevision = scan.variables?.revision;
  const complete = scan.data?.complete === true && scan.variables?.operation === 'discover-wired';
  const stale = Boolean(scanRevision && scanRevision !== view.revision);
  const pending = scan.isPending || add.isPending;
  const busy = disabled || pending || view.automation.phase !== 'ready';
  const included = new Set(modules.map((module) => module.id));
  const candidates = complete && !stale ? records(scan.data?.modules).filter(
    (module) => typeof module.moduleId !== 'number' || !included.has(module.moduleId),
  ) : [];

  // handlers
  function discover(operation: 'discover-wired' | 'stop-discovery') {
    setSelected([]);
    add.reset();
    scan.mutate({ operation, revision: view.revision }, {
      onSuccess: (result) => setNeedsStop(result.stopped === false),
    });
  }

  function addSelected() {
    if (!scanRevision || stale || !complete || busy || !selected.length) return;
    add.mutate({ identities: selected, revision: scanRevision }, {
      onSuccess: (result) => {
        const id = records(result.added)[0]?.id;
        onAdded(typeof id === 'number' ? id : undefined);
      },
    });
  }

  // jsx
  return <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
    <DialogContent onCloseAutoFocus={(event) => { event.preventDefault(); onFocusReturn(); }}>
      <DialogHeader>
        <DialogTitle>{copy.add}</DialogTitle>
        <DialogDescription>{copy.addHelp(profile.name)}</DialogDescription>
      </DialogHeader>
      {scan.isPending && <p role="status" className={cn(styles.note())}>{scan.variables?.operation === 'stop-discovery' ? copy.stopping : copy.scanning}</p>}
      {stale && <p role="status" className={cn(styles.note())}>{copy.scanAgain}</p>}
      {complete && !stale && !candidates.length && <p role="status" className={cn(styles.note())}>{copy.emptyScan}</p>}
      {candidates.length > 0 && <div className={cn(styles.results)}>
        {candidates.map((module) => {
          const identity = text(module.identity);
          const kind = text(module.kind);
          const productName = copy.scanNames.get(kind);
          const name = view.modules.modules.find((item) => item.id === module.moduleId)?.name ?? productName ?? copy.unknownModule;
          const available = Boolean(identity && productName && module.identityMatches === true);
          const detail = module.identityMatches !== true ? copy.identityMismatch : !productName ? copy.unsupported : copy.scanAddress(text(module.address, identity));
          return <CheckField key={identity} label={`${name} · ${detail}`} disabled={busy || !available}
            checked={selected.includes(identity)}
            onCheckedChange={(checked) => setSelected((current) => checked === true ? [...current, identity] : current.filter((value) => value !== identity))} />;
        })}
      </div>}
      {scan.data?.complete === false && <p role="alert" className={cn(styles.error())}>{text(scan.data?.warning, copy.scanFailed)}</p>}
      {(scan.error || add.error) && <p role="alert" className={cn(styles.error())}>{(scan.error ?? add.error)?.message}</p>}
      <DialogFooter>
        <DialogClose asChild><Button variant="ghost" disabled={pending}>{copy.cancel}</Button></DialogClose>
        {needsStop
          ? <Button disabled={busy} onClick={() => discover('stop-discovery')}>{copy.stopScan}</Button>
          : <Button variant={selected.length ? 'secondary' : 'default'} disabled={busy} onClick={() => discover('discover-wired')}>{complete ? copy.rescan : copy.scan}</Button>}
        {candidates.length > 0 && <Button disabled={busy || !selected.length} onClick={addSelected}>{add.isPending ? copy.adding : copy.addSelected}</Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
