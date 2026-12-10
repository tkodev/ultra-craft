import { Plus } from 'lucide-react';
import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { Heading, cn, cva } from '@ultra-craft/ui';

const styles = {
  panel: cva('min-w-0 overflow-hidden rounded-xl border border-border bg-surface'),
  grid: cva('grid min-w-0 justify-start gap-2 bg-background bg-[radial-gradient(var(--color-border)_1px,transparent_1px)] bg-size-[16px_16px] p-3 sm:p-4', {
    variants: {
      fluid: {
        true: 'grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(9rem,1fr))]',
        false: 'grid-cols-[repeat(auto-fill,minmax(0,min(var(--workspace-tile-size),calc(50%_-_0.25rem))))]',
      },
    },
    defaultVariants: { fluid: false },
  }),
  footer: cva('grid gap-2 border-t border-border px-4 py-2 sm:px-5'),
  item: cva('grid h-(--workspace-tile-size) min-w-0 grid-rows-[minmax(0,1fr)]', {
    variants: { wide: { true: 'col-span-2' } },
  }),
  tile: cva('focus-ring flex min-h-0 min-w-0 flex-col items-center justify-center gap-1 overflow-hidden rounded-lg border px-2.5 py-2 text-center text-foreground motion-safe:transition-colors disabled:opacity-50 sm:px-3', {
    variants: {
      selected: {
        true: 'border-primary bg-raised ring-1 ring-inset ring-primary',
        false: 'border-border bg-surface enabled:hover:border-control enabled:hover:bg-raised',
      },
    },
  }),
  preview: cva('flex h-8 w-full shrink-0 items-center justify-center sm:h-9'),
  label: cva('w-full shrink-0 truncate text-sm font-medium'),
  detail: cva('min-h-4 w-full shrink-0 truncate text-xs text-muted-foreground'),
  add: cva('focus-ring grid min-h-0 min-w-0 content-center justify-items-center gap-2 rounded-lg border border-dashed border-control/75 px-2 py-2 text-center text-sm font-medium text-muted-foreground enabled:hover:border-control enabled:hover:bg-surface enabled:hover:text-foreground disabled:opacity-50'),
  icon: cva('size-4 shrink-0'),
};

type TilePickerProps = ComponentPropsWithoutRef<'section'> & {
  headingAs?: 'h2' | 'h3';
  headingId: string;
  label: string;
  actions?: ReactNode;
  navigationLabel?: string;
  footer?: ReactNode;
  fluid?: boolean;
};
type TilePickerRef = HTMLElement;
type SelectionTileProps = ComponentPropsWithoutRef<'button'> & {
  label: string;
  preview: ReactNode;
  previewClassName?: string;
  detail?: ReactNode;
  selected: boolean;
  wide?: boolean;
};
type SelectionTileRef = HTMLButtonElement;
type AddTileProps = ComponentPropsWithoutRef<'button'>;
type AddTileRef = HTMLButtonElement;

const TilePicker = forwardRef<TilePickerRef, TilePickerProps>((props, ref) => {
  const { headingAs, headingId, label, actions, navigationLabel, footer, fluid, className, children, ...rest } = props;
  const grid = <ul role="list" className={cn(styles.grid({ fluid }))}>{children}</ul>;

  return <section ref={ref} aria-labelledby={headingId} className={cn(styles.panel(), className)} {...rest}>
    <Heading as={headingAs} id={headingId} variant="card" actions={actions}>{label}</Heading>
    {navigationLabel ? <nav aria-label={navigationLabel}>{grid}</nav> : grid}
    {footer && <div className={cn(styles.footer())}>{footer}</div>}
  </section>;
});
TilePicker.displayName = 'TilePicker';

const SelectionTile = forwardRef<SelectionTileRef, SelectionTileProps>((props, ref) => {
  const { label, preview, previewClassName, detail, selected, wide, className, children, ...rest } = props;

  return <li className={cn(styles.item({ wide }))}>
    <button ref={ref} type="button" className={cn(styles.tile({ selected }), className)} {...rest}>
      <span className={cn(styles.preview(), previewClassName)} aria-hidden="true">{preview}</span>
      <span className={cn(styles.label())}>{label}</span>
      <span className={cn(styles.detail())}>{detail}</span>
      {children}
    </button>
  </li>;
});
SelectionTile.displayName = 'SelectionTile';

const AddTile = forwardRef<AddTileRef, AddTileProps>(({ className, children, ...rest }, ref) => (
  <li className={cn(styles.item())}>
    <button ref={ref} type="button" aria-haspopup="dialog" className={cn(styles.add(), className)} {...rest}>
      <Plus aria-hidden="true" className={cn(styles.icon())} />{children}
    </button>
  </li>
));
AddTile.displayName = 'AddTile';

export { AddTile, SelectionTile, TilePicker };
export type { AddTileProps, AddTileRef, SelectionTileProps, SelectionTileRef, TilePickerProps, TilePickerRef };
