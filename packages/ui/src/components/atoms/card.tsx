import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { cn, cva, type VariantProps } from "../../utils/theme";

const styles = {
  root: cva("min-w-0 rounded-xl border border-border text-card-foreground", {
    variants: {
      variant: {
        default: "bg-card",
        raised: "bg-secondary text-secondary-foreground",
        outline: "bg-transparent",
      },
    },
    defaultVariants: { variant: "default" },
  }),
};

type CardRef = HTMLDivElement;
type CardProps = ComponentPropsWithoutRef<"div"> & VariantProps<typeof styles.root>;

/** Let the consuming layout set the card's spacing and content structure. */
const Card = forwardRef<CardRef, CardProps>((props, ref) => {
  // props
  const { variant, className, ...rest } = props;

  // jsx
  return <div ref={ref} data-slot="card" className={cn(styles.root({ variant }), className)} {...rest} />;
});
Card.displayName = "Card";

export { Card, Card as Panel };
export type { CardProps, CardRef, CardProps as PanelProps, CardRef as PanelRef };
