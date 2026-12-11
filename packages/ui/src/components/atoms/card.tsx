import { Slot } from "radix-ui";
import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { cn, cva, type VariantProps } from "../../utils/theme";

const styles = {
  root: cva("min-w-0 overflow-hidden rounded-xl border border-border text-card-foreground", {
    variants: {
      variant: {
        default: "bg-card",
        raised: "bg-secondary text-secondary-foreground",
        outline: "bg-transparent",
      },
    },
    defaultVariants: { variant: "default" },
  }),
  content: cva("min-w-0", {
    variants: { inset: { true: "p-4 sm:px-5" } },
    defaultVariants: { inset: true },
  }),
  footer: cva("min-w-0 border-t border-border px-4 py-3 sm:px-5"),
};

type CardRef = HTMLDivElement;
type CardProps = ComponentPropsWithoutRef<"div"> & VariantProps<typeof styles.root> & { asChild?: boolean };
type CardContentRef = HTMLDivElement;
type CardContentProps = ComponentPropsWithoutRef<"div"> & VariantProps<typeof styles.content> & { asChild?: boolean };
type CardFooterRef = HTMLDivElement;
type CardFooterProps = ComponentPropsWithoutRef<"div">;

const Card = forwardRef<CardRef, CardProps>((props, ref) => {
  // props
  const { asChild, variant, className, ...rest } = props;

  // render vars
  const Component = asChild ? Slot.Root : "div";

  // jsx
  return <Component ref={ref} data-slot="card" className={cn(styles.root({ variant }), className)} {...rest} />;
});
Card.displayName = "Card";

const CardContent = forwardRef<CardContentRef, CardContentProps>((props, ref) => {
  // props
  const { asChild, inset, className, ...rest } = props;

  // render vars
  const Component = asChild ? Slot.Root : "div";

  // jsx
  return <Component ref={ref} data-slot="card-content" className={cn(styles.content({ inset }), className)} {...rest} />;
});
CardContent.displayName = "CardContent";

const CardFooter = forwardRef<CardFooterRef, CardFooterProps>(({ className, ...props }, ref) => (
  <div ref={ref} data-slot="card-footer" className={cn(styles.footer(), className)} {...props} />
));
CardFooter.displayName = "CardFooter";

export { Card, CardContent, CardFooter };
export type { CardProps, CardRef, CardContentProps, CardContentRef, CardFooterProps, CardFooterRef };
