import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { cn, cva, type VariantProps } from '../../utils/theme';

const styles = {
  root: cva('flex min-w-0 flex-wrap items-end justify-between gap-4', {
    variants: { variant: { section: 'border-t border-border pt-4', page: '', plain: '' } },
    defaultVariants: { variant: 'section' },
  }),
  content: cva('grid min-w-0 gap-1'),
  identity: cva('flex min-w-0 flex-wrap items-center gap-2'),
  title: cva('min-w-0 scroll-mt-4 wrap-break-word font-medium', {
    variants: { size: { page: 'text-page tracking-tight', section: 'text-section tracking-tight', subsection: 'text-sm', item: 'text-base' } },
    defaultVariants: { size: 'section' },
  }),
  eyebrow: cva('text-xs font-medium text-muted-foreground'),
  description: cva('text-sm text-muted-foreground'),
  actions: cva('flex min-w-0 flex-wrap items-center gap-2'),
};

type HeadingRef = HTMLHeadingElement;
type HeadingProps = ComponentPropsWithoutRef<'h2'> & VariantProps<typeof styles.root> & VariantProps<typeof styles.title> & {
  as?: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
  eyebrow?: ReactNode;
  description?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
  titleClassName?: string;
};

/** Section borders belong to this header; plain titles fit cards and Radix dialogs. */
const Heading = forwardRef<HeadingRef, HeadingProps>((props, ref) => {
  // props
  const { as: Tag = 'h2', variant = 'section', size = Tag === 'h1' ? 'page' : Tag === 'h2' ? 'section' : 'subsection', eyebrow, description, badge, actions, titleClassName, className, children, ...rest } = props;

  // jsx
  if (variant === 'plain') return <Tag ref={ref} data-slot="heading-title" className={cn(styles.title({ size }), titleClassName, className)} {...rest}>{children}</Tag>;
  return (
    <header data-slot="heading" data-variant={variant} className={cn(styles.root({ variant }), className)}>
      <div className={cn(styles.content())}>
        {eyebrow && <p className={cn(styles.eyebrow())}>{eyebrow}</p>}
        <div className={cn(styles.identity())}>
          <Tag ref={ref} data-slot="heading-title" className={cn(styles.title({ size }), titleClassName)} {...rest}>{children}</Tag>
          {badge}
        </div>
        {description && <p className={cn(styles.description())}>{description}</p>}
      </div>
      {actions && <div className={cn(styles.actions())}>{actions}</div>}
    </header>
  );
});
Heading.displayName = 'Heading';

export { Heading };
export type { HeadingProps, HeadingRef };
