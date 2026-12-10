import { Slot } from "radix-ui";
import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { cn, cva, type VariantProps } from "../../utils/theme";

const styles = {
  root: cva(
    "focus-ring w-fit shrink-0 items-center gap-1 rounded-full border border-transparent font-medium [&>svg]:pointer-events-none [&>svg]:size-3",
    {
      variants: {
        size: {
          default: "inline-flex px-2 py-0.5 text-meta",
          compact: "inline-block max-w-full truncate px-1.5 py-0 text-xs leading-3",
        },
        variant: {
          default: "border-border bg-secondary text-secondary-foreground",
          secondary: "border-border bg-muted text-muted-foreground",
          outline: "border-border text-foreground",
          success: "border-success/25 bg-success/10 text-success",
          warning: "border-warning/25 bg-warning/10 text-warning",
          destructive: "border-destructive/25 bg-destructive/10 text-destructive",
        },
      },
      defaultVariants: { size: "default", variant: "default" },
    },
  ),
};

type BadgeRef = HTMLSpanElement;
type BadgeProps = ComponentPropsWithoutRef<"span"> &
  VariantProps<typeof styles.root> & { asChild?: boolean };

const Badge = forwardRef<BadgeRef, BadgeProps>((props, ref) => {
  // props
  const { asChild, size, variant, className, ...rest } = props;

  // render vars
  const Component = asChild ? Slot.Root : "span";

  // jsx
  return (
    <Component ref={ref} data-slot="badge" className={cn(styles.root({ size, variant }), className)} {...rest} />
  );
});
Badge.displayName = "Badge";

export { Badge };
export type { BadgeProps, BadgeRef };
