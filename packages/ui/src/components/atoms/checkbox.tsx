"use client";

import { CheckIcon, MinusIcon } from "lucide-react";
import { Checkbox as CheckboxPrimitive } from "radix-ui";
import { forwardRef, type ComponentPropsWithoutRef, type ComponentRef } from "react";
import { cn, cva } from "../../utils/theme";

const styles = {
  root: cva(
    "focus-ring group/checkbox inline-grid size-9 shrink-0 place-items-center rounded-md disabled:cursor-not-allowed disabled:opacity-60 pointer-coarse:size-11",
  ),
  box: cva(
    "grid size-4.5 place-items-center rounded-sm border border-input bg-background text-primary-foreground motion-safe:transition-colors group-hover/checkbox:border-ring group-aria-invalid/checkbox:border-destructive group-data-[state=checked]/checkbox:border-primary group-data-[state=checked]/checkbox:bg-primary group-data-[state=indeterminate]/checkbox:border-primary group-data-[state=indeterminate]/checkbox:bg-primary",
  ),
  indicator: cva("grid place-items-center [&>svg]:size-3.5"),
  checked: cva("group-data-[state=indeterminate]/checkbox:hidden"),
  indeterminate: cva("hidden group-data-[state=indeterminate]/checkbox:block"),
};

type CheckboxRef = ComponentRef<typeof CheckboxPrimitive.Root>;
type CheckboxProps = ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>;

const Checkbox = forwardRef<CheckboxRef, CheckboxProps>((props, ref) => {
  // props
  const { asChild, children, className, ...rest } = props;

  // jsx
  return (
    <CheckboxPrimitive.Root
      ref={ref}
      asChild={asChild}
      data-slot="checkbox"
      className={cn(styles.root(), className)}
      {...rest}
    >
      {asChild ? children : (
        <span className={cn(styles.box())} aria-hidden="true">
          <CheckboxPrimitive.Indicator data-slot="checkbox-indicator" className={cn(styles.indicator())}>
            <CheckIcon className={cn(styles.checked())} />
            <MinusIcon className={cn(styles.indeterminate())} />
          </CheckboxPrimitive.Indicator>
        </span>
      )}
    </CheckboxPrimitive.Root>
  );
});
Checkbox.displayName = "Checkbox";

export { Checkbox };
export type { CheckboxProps, CheckboxRef };
