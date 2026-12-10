'use client';

import { forwardRef, useId, type ReactNode } from 'react';
import { Dialog, DialogContent, DialogTitle, Heading, cn, cva } from '@ultra-craft/ui';

const styles = {
  row: cva('grid min-w-0 grid-cols-[minmax(0,1fr)] items-stretch gap-4', {
    variants: { withOptions: { true: 'xl:grid-cols-[minmax(0,1fr)_minmax(17.5rem,24rem)]' } },
  }),
  panel: cva('min-w-0 overflow-hidden rounded-xl border border-border bg-surface'),
  dialog: cva('inset-x-0 top-auto bottom-0 max-h-[calc(100dvh-2rem)] max-w-none translate-y-0 gap-0 rounded-b-none p-0 sm:inset-x-4 sm:top-1/2 sm:bottom-auto sm:max-w-lg sm:-translate-y-1/2 sm:rounded-b-xl sm:p-0'),
};

export function InspectorRow({ children, options }: { children: ReactNode; options?: ReactNode }) {
  return <div className={cn(styles.row({ withOptions: Boolean(options) }))}>
    {children}
    {options}
  </div>;
}

type ResponsiveInspectorProps = {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
} & ({ mode: 'side' } | { mode: 'dialog'; onDismiss: () => void; onCloseAutoFocus?: (event: Event) => void });
type ResponsiveInspectorRef = HTMLHeadingElement;

const ResponsiveInspector = forwardRef<ResponsiveInspectorRef, ResponsiveInspectorProps>((props, ref) => {
  const { title, subtitle, actions, children } = props;
  const headingId = useId();
  const header = <Heading ref={ref} {...(props.mode === 'side' ? { id: headingId } : {})} tabIndex={-1} variant="card"
    subtitle={subtitle} actions={actions}>{title}</Heading>;

  if (props.mode === 'side') return <aside aria-labelledby={headingId} className={cn(styles.panel())}>{header}{children}</aside>;

  return <Dialog open onOpenChange={(open) => { if (!open) props.onDismiss(); }}>
    <DialogContent aria-describedby={undefined} className={cn(styles.dialog())} onCloseAutoFocus={props.onCloseAutoFocus}>
      <DialogTitle asChild>{header}</DialogTitle>
      {children}
    </DialogContent>
  </Dialog>;
});
ResponsiveInspector.displayName = 'ResponsiveInspector';

export { ResponsiveInspector };
export type { ResponsiveInspectorProps, ResponsiveInspectorRef };
