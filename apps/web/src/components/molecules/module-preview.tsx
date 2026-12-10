import { forwardRef } from 'react';
import { AppWindow, Clock3, CloudSun, Cpu, Power, Radio, SlidersHorizontal } from 'lucide-react';
import type { Module, Widget } from '@ultra-craft/api';
import { cn, cva } from '@ultra-craft/ui';

const styles = {
  root: cva('flex h-10 w-full items-center justify-center sm:h-12'),
  homescreen: cva('grid aspect-[1424/280] w-full max-w-52 grid-flow-col grid-cols-5 grid-rows-1 gap-0.5 rounded-md border border-control bg-background p-1'),
  widget: cva('grid min-h-0 min-w-0 place-items-center rounded-sm border border-border bg-raised text-muted-foreground', {
    variants: { wide: { true: 'col-span-2', false: '' } },
  }),
  empty: cva('min-w-0 rounded-sm border border-dashed border-control/70'),
  keys: cva('grid grid-cols-3 gap-1'),
  key: cva('size-3.5 rounded-sm border border-control bg-background sm:size-4', {
    variants: { assigned: { true: 'border-primary bg-primary/20', false: '' } },
  }),
  knob: cva('grid size-8 place-items-center rounded-full border border-control bg-background text-muted-foreground sm:size-9'),
  knobCenter: cva('size-3 rounded-full border border-control bg-raised'),
  dots: cva('grid grid-cols-3 gap-0.5 rounded-md border border-control bg-background p-1'),
  dot: cva('size-2 rounded-xs border border-control bg-raised'),
  symbol: cva('size-6 text-muted-foreground sm:size-7'),
  glyph: cva('size-2.5 sm:size-3'),
};

const widgetIcons = {
  APPS: AppWindow,
  TIME: Clock3,
  WORLD_TIME: Clock3,
  WEATHER: CloudSun,
  CPU: Cpu,
};
const dotKeys = ['button1', 'button2', 'button3'];
const vivoSlots = [1, 2, 3, 4, 5, 6];

type ModulePreviewProps = { widgets: Widget[] } | { module: Module; profileId: number };
type ModulePreviewRef = HTMLSpanElement;

function CoreBarPreview({ widgets }: { widgets: Widget[] }) {
  let available = 5;
  const placements = widgets.flatMap((widget) => {
    const width = widget.nativeType === 'TIME' ? 2 : 1;
    if (available < width) return [];
    available -= width;
    return [{ widget, wide: width === 2 }];
  });
  return <span className={cn(styles.homescreen())}>
    {placements.map(({ widget, wide }) => {
      const Glyph = widgetIcons[widget.nativeType as keyof typeof widgetIcons] ?? SlidersHorizontal;
      return <span key={widget.id} className={cn(styles.widget({ wide }))}><Glyph className={cn(styles.glyph())} /></span>;
    })}
    {Array.from({ length: available }, (_, index) => <span key={index} className={cn(styles.empty())} />)}
  </span>;
}

function AttachedModulePreview({ module, profileId }: { module: Module; profileId: number }) {
  switch (module.kind) {
    case 'dot-key': {
      const bindings = module.profiles.find((profile) => profile.profileId === profileId)?.bindings ?? [];
      const assigned = new Set(bindings.filter((binding) => binding.enabled === true || binding.state === 'enabled').map((binding) => binding.button));
      return <span className={cn(styles.keys())}>{dotKeys.map((key) => <span key={key} className={cn(styles.key({ assigned: assigned.has(key) }))} />)}</span>;
    }
    case 'knob-key':
      return <span className={cn(styles.knob())}><span className={cn(styles.knobCenter())} /></span>;
    case 'vivo-cube':
      return <span className={cn(styles.dots())}>{vivoSlots.map((slot) => <span key={slot} className={cn(styles.dot())} />)}</span>;
    case 'sense-cube':
      return <Radio className={cn(styles.symbol())} />;
    case 'pc-boot-card':
      return <Power className={cn(styles.symbol())} />;
    default:
      return <SlidersHorizontal className={cn(styles.symbol())} />;
  }
}

const ModulePreview = forwardRef<ModulePreviewRef, ModulePreviewProps>((props, ref) => (
  <span ref={ref} aria-hidden="true" className={cn(styles.root())}>
    {'widgets' in props ? <CoreBarPreview widgets={props.widgets} /> : <AttachedModulePreview {...props} />}
  </span>
));
ModulePreview.displayName = 'ModulePreview';

export { ModulePreview };
export type { ModulePreviewProps, ModulePreviewRef };
