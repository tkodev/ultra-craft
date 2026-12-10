"use client";

import { Switch as SwitchPrimitive } from "radix-ui";
import { forwardRef, type ComponentPropsWithoutRef, type ComponentRef } from "react";
import { cn, cva, type VariantProps } from "../../utils/theme";

const styles = {
  root: cva(
    "focus-ring group/switch inline-grid h-9 min-w-9 shrink-0 place-items-center rounded-md disabled:cursor-not-allowed disabled:opacity-60 pointer-coarse:h-11 pointer-coarse:min-w-11",
  ),
  track: cva(
    "inline-flex items-center rounded-full border border-input bg-muted px-0.5 motion-safe:transition-colors group-hover/switch:border-ring group-aria-invalid/switch:border-destructive group-data-[state=checked]/switch:border-success group-data-[state=checked]/switch:bg-success",
    {
      variants: {
        size: { default: "h-5 w-9", sm: "h-4 w-7" },
      },
      defaultVariants: { size: "default" },
    },
  ),
  thumb: cva(
    "pointer-events-none block rounded-full bg-muted-foreground motion-safe:transition-transform data-[state=checked]:bg-background",
    {
      variants: {
        size: {
          default: "size-3.5 data-[state=checked]:translate-x-4 rtl:data-[state=checked]:-translate-x-4",
          sm: "size-3 data-[state=checked]:translate-x-2.5 rtl:data-[state=checked]:-translate-x-2.5",
        },
      },
      defaultVariants: { size: "default" },
    },
  ),
};

type SwitchRef = ComponentRef<typeof SwitchPrimitive.Root>;
type SwitchProps = ComponentPropsWithoutRef<typeof SwitchPrimitive.Root> & VariantProps<typeof styles.track>;

const Switch = forwardRef<SwitchRef, SwitchProps>((props, ref) => {
  // props
  const { asChild, children, className, size, ...rest } = props;

  // jsx
  return (
    <SwitchPrimitive.Root
      ref={ref}
      asChild={asChild}
      data-slot="switch"
      className={cn(styles.root(), className)}
      {...rest}
    >
      {asChild ? children : (
        <span className={cn(styles.track({ size }))} aria-hidden="true">
          <SwitchPrimitive.Thumb data-slot="switch-thumb" className={cn(styles.thumb({ size }))} />
        </span>
      )}
    </SwitchPrimitive.Root>
  );
});
Switch.displayName = "Switch";

export { Switch };
export type { SwitchProps, SwitchRef };
