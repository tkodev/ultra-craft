"use client";

import { Tabs as TabsPrimitive } from "radix-ui";
import { forwardRef, type ComponentPropsWithoutRef, type ComponentRef } from "react";
import { cn, cva, type VariantProps } from "../../utils/theme";

const styles = {
  root: cva("group/tabs flex min-w-0 gap-3 data-[orientation=horizontal]:flex-col"),
  list: cva(
    "group/tabs-list flex w-fit max-w-full shrink-0 items-stretch gap-1 text-muted-foreground data-[orientation=horizontal]:overflow-x-auto data-[orientation=vertical]:flex-col",
    {
      variants: {
        variant: {
          default: "rounded-lg border border-border bg-muted p-0.5",
          line: "border-b border-border data-[orientation=vertical]:border-e data-[orientation=vertical]:border-b-0",
        },
      },
      defaultVariants: { variant: "default" },
    },
  ),
  trigger: cva(
    "inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md border border-transparent px-3 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60 motion-safe:transition-colors pointer-coarse:min-h-11 pointer-coarse:min-w-11 data-[orientation=vertical]:justify-start data-[state=active]:text-foreground group-data-[variant=default]/tabs-list:data-[state=active]:border-border group-data-[variant=default]/tabs-list:data-[state=active]:bg-secondary group-data-[variant=line]/tabs-list:rounded-none group-data-[variant=line]/tabs-list:border-b-2 group-data-[variant=line]/tabs-list:data-[orientation=vertical]:border-e-2 group-data-[variant=line]/tabs-list:data-[orientation=vertical]:border-b-0 group-data-[variant=line]/tabs-list:data-[state=active]:border-primary [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  ),
  content: cva("focus-ring min-w-0 flex-1"),
};

type TabsRef = ComponentRef<typeof TabsPrimitive.Root>;
type TabsProps = ComponentPropsWithoutRef<typeof TabsPrimitive.Root>;

const Tabs = forwardRef<TabsRef, TabsProps>((props, ref) => {
  // props
  const { className, ...rest } = props;

  // jsx
  return <TabsPrimitive.Root ref={ref} data-slot="tabs" className={cn(styles.root(), className)} {...rest} />;
});
Tabs.displayName = "Tabs";

type TabsListRef = ComponentRef<typeof TabsPrimitive.List>;
type TabsListProps = ComponentPropsWithoutRef<typeof TabsPrimitive.List> & VariantProps<typeof styles.list>;

const TabsList = forwardRef<TabsListRef, TabsListProps>((props, ref) => {
  // props
  const { className, variant = "default", ...rest } = props;

  // jsx
  return (
    <TabsPrimitive.List
      ref={ref}
      data-slot="tabs-list"
      data-variant={variant}
      className={cn(styles.list({ variant }), className)}
      {...rest}
    />
  );
});
TabsList.displayName = "TabsList";

type TabsTriggerRef = ComponentRef<typeof TabsPrimitive.Trigger>;
type TabsTriggerProps = ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>;

const TabsTrigger = forwardRef<TabsTriggerRef, TabsTriggerProps>((props, ref) => {
  // props
  const { className, ...rest } = props;

  // jsx
  return (
    <TabsPrimitive.Trigger ref={ref} data-slot="tabs-trigger" className={cn(styles.trigger(), className)} {...rest} />
  );
});
TabsTrigger.displayName = "TabsTrigger";

type TabsContentRef = ComponentRef<typeof TabsPrimitive.Content>;
type TabsContentProps = ComponentPropsWithoutRef<typeof TabsPrimitive.Content>;

const TabsContent = forwardRef<TabsContentRef, TabsContentProps>((props, ref) => {
  // props
  const { className, ...rest } = props;

  // jsx
  return (
    <TabsPrimitive.Content ref={ref} data-slot="tabs-content" className={cn(styles.content(), className)} {...rest} />
  );
});
TabsContent.displayName = "TabsContent";

export { Tabs, TabsContent, TabsList, TabsTrigger };
export type {
  TabsContentProps,
  TabsContentRef,
  TabsListProps,
  TabsListRef,
  TabsProps,
  TabsRef,
  TabsTriggerProps,
  TabsTriggerRef,
};
