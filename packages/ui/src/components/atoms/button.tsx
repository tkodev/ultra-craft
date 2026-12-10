import { Slot } from "radix-ui";
import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { cn, cva, type VariantProps } from "../../utils/theme";

const styles = {
  root: cva(
    "focus-ring inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center gap-2 rounded-md border border-transparent bg-clip-padding text-sm font-medium motion-safe:transition-colors disabled:cursor-not-allowed disabled:opacity-60 pointer-coarse:min-h-11 pointer-coarse:min-w-11 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
    {
      variants: {
        variant: {
          default: "bg-primary text-primary-foreground hover:bg-primary/85",
          secondary: "border-border bg-secondary text-secondary-foreground hover:bg-accent hover:text-accent-foreground",
          outline: "border-border text-foreground hover:bg-accent hover:text-accent-foreground",
          ghost: "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
          destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/85",
          link: "text-foreground underline-offset-4 hover:underline",
        },
        size: {
          default: "px-3 py-1.5",
          icon: "px-0",
        },
      },
      defaultVariants: { variant: "default", size: "default" },
    },
  ),
};

type ButtonRef = HTMLButtonElement;
type ButtonProps = Omit<ComponentPropsWithoutRef<"button">, "disabled"> &
  VariantProps<typeof styles.root> &
  ({ asChild?: false; disabled?: boolean } | { asChild: true; disabled?: never });

const Button = forwardRef<ButtonRef, ButtonProps>((props, ref) => {
  // props
  const { asChild, variant, size, className, type = "button", ...rest } = props;

  // render vars
  const Component = asChild ? Slot.Root : "button";

  // jsx
  return (
    <Component
      ref={ref}
      data-slot="button"
      type={asChild ? undefined : type}
      className={cn(styles.root({ variant, size }), className)}
      {...rest}
    />
  );
});
Button.displayName = "Button";

export { Button };
export type { ButtonProps, ButtonRef };
