"use client";

import { Tooltip as TooltipPrimitive } from "radix-ui";
import { forwardRef, type ComponentPropsWithoutRef, type ComponentRef } from "react";
import { cn, cva } from "../../utils/theme";

const styles = {
  content: cva(
    "z-50 w-fit max-w-xs rounded-md border border-border bg-popover px-2.5 py-1.5 text-meta text-popover-foreground shadow-md",
  ),
  arrow: cva("fill-popover"),
};

const TooltipProvider = TooltipPrimitive.Provider;
const Tooltip = TooltipPrimitive.Root;

type TooltipProviderProps = ComponentPropsWithoutRef<typeof TooltipProvider>;
type TooltipProps = ComponentPropsWithoutRef<typeof Tooltip>;
type TooltipTriggerRef = ComponentRef<typeof TooltipPrimitive.Trigger>;
type TooltipTriggerProps = ComponentPropsWithoutRef<typeof TooltipPrimitive.Trigger>;

const TooltipTrigger = forwardRef<TooltipTriggerRef, TooltipTriggerProps>((props, ref) => {
  // jsx
  return <TooltipPrimitive.Trigger ref={ref} data-slot="tooltip-trigger" {...props} />;
});
TooltipTrigger.displayName = "TooltipTrigger";

type TooltipContentRef = ComponentRef<typeof TooltipPrimitive.Content>;
type TooltipContentProps = ComponentPropsWithoutRef<typeof TooltipPrimitive.Content>;

const TooltipContent = forwardRef<TooltipContentRef, TooltipContentProps>((props, ref) => {
  // props
  const { children, className, sideOffset = 6, ...rest } = props;

  // jsx
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        ref={ref}
        data-slot="tooltip-content"
        sideOffset={sideOffset}
        className={cn(styles.content(), className)}
        {...rest}
      >
        {children}
        <TooltipPrimitive.Arrow className={cn(styles.arrow())} />
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  );
});
TooltipContent.displayName = "TooltipContent";

export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger };
export type { TooltipContentProps, TooltipContentRef, TooltipProps, TooltipProviderProps, TooltipTriggerProps, TooltipTriggerRef };
