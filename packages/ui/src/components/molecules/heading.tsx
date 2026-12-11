import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { cn, cva, type VariantProps } from '../../utils/theme';

const styles = {
  root: cva('flex min-w-0 flex-wrap items-center justify-between gap-4', {
    variants: {
      topBorder: { true: 'border-t border-border pt-4' },
      bottomBorder: { true: 'border-b border-border' },
      inset: { true: 'px-4 py-4 sm:px-5' },
    },
    compoundVariants: [{ bottomBorder: true, inset: false, class: 'pb-3' }],
  }),
  content: cva('grid min-w-0 gap-1'),
  identity: cva('flex min-w-0 flex-wrap items-center gap-2'),
  title: cva('min-w-0 scroll-mt-4 wrap-break-word font-medium', {
    variants: { size: { page: 'text-page tracking-tight', section: 'text-section tracking-tight', subsection: 'text-sm', item: 'text-base' } },
    defaultVariants: { size: 'section' },
  }),
  supporting: cva('text-sm text-muted-foreground'),
  actions: cva('ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2'),
  card: cva('min-h-[70px] content-center pointer-coarse:min-h-[calc(4.75rem+1px)]'),
};

type HeadingRef = HTMLHeadingElement;
type HeadingProps = ComponentPropsWithoutRef<'h2'> & VariantProps<typeof styles.title> & {
  as?: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
  variant?: 'section' | 'page' | 'card' | 'plain';
  topBorder?: boolean;
  bottomBorder?: boolean;
  inset?: boolean;
  subtitle?: ReactNode;
  description?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
  titleClassName?: string;
};
type CardHeaderRef = HeadingRef;
type CardHeaderProps = Omit<HeadingProps, 'variant' | 'inset' | 'topBorder' | 'bottomBorder'> & { divider?: boolean };

const Heading = forwardRef<HeadingRef, HeadingProps>((props, ref) => {
  // props
  const { as: Tag = 'h2', variant = 'section', topBorder = variant === 'section', bottomBorder = variant === 'card', inset = variant === 'card',
    size = Tag === 'h1' ? 'page' : Tag === 'h2' || variant === 'card' ? 'section' : 'subsection',
    subtitle, description, badge, actions, titleClassName, className, children, ...rest } = props;

  // jsx
  if (variant === 'plain') return <Tag ref={ref} data-slot="heading-title" className={cn(styles.title({ size }), titleClassName, className)} {...rest}>{children}</Tag>;
  return (
    <header data-slot="heading" data-variant={variant} className={cn(styles.root({ topBorder, bottomBorder, inset }), className)}>
      <div className={cn(styles.content())}>
        <div className={cn(styles.identity())}>
          <Tag ref={ref} data-slot="heading-title" className={cn(styles.title({ size }), titleClassName)} {...rest}>{children}</Tag>
          {badge}
        </div>
        {subtitle && <p className={cn(styles.supporting())}>{subtitle}</p>}
        {description && <p className={cn(styles.supporting())}>{description}</p>}
      </div>
      {actions && <div className={cn(styles.actions())}>{actions}</div>}
    </header>
  );
});
Heading.displayName = 'Heading';

const CardHeader = forwardRef<CardHeaderRef, CardHeaderProps>(({ divider = true, className, ...props }, ref) => (
  <Heading {...props} ref={ref} variant="card" bottomBorder={divider} className={cn(styles.card(), className)} />
));
CardHeader.displayName = 'CardHeader';

export { Heading, CardHeader };
export type { HeadingProps, HeadingRef, CardHeaderProps, CardHeaderRef };
