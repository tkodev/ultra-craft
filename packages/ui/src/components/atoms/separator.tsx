"use client";

import { Separator as SeparatorPrimitive } from "radix-ui";
import { forwardRef, type ComponentPropsWithoutRef, type ComponentRef } from "react";
import { cn, cva } from "../../utils/theme";

const styles = {
  root: cva(
    "shrink-0 bg-border data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:w-px data-[orientation=vertical]:self-stretch",
  ),
};

type SeparatorRef = ComponentRef<typeof SeparatorPrimitive.Root>;
type SeparatorProps = ComponentPropsWithoutRef<typeof SeparatorPrimitive.Root>;

const Separator = forwardRef<SeparatorRef, SeparatorProps>((props, ref) => {
  // props
  const { className, decorative = true, ...rest } = props;

  // jsx
  return (
    <SeparatorPrimitive.Root
      ref={ref}
      data-slot="separator"
      decorative={decorative}
      className={cn(styles.root(), className)}
      {...rest}
    />
  );
});
Separator.displayName = "Separator";

export { Separator };
export type { SeparatorProps, SeparatorRef };
