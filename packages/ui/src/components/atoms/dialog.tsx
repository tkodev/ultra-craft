"use client";

import { Dialog as DialogPrimitive } from "radix-ui";
import { forwardRef, useRef, type ComponentPropsWithoutRef, type ComponentRef } from "react";
import { Heading } from "../molecules/heading";
import { cn, cva } from "../../utils/theme";

const styles = {
  overlay: cva("fixed inset-0 isolate z-50 bg-overlay/75"),
  content: cva(
    "focus-ring fixed inset-x-4 top-1/2 z-50 mx-auto grid max-h-[calc(100dvh-2rem)] max-w-lg -translate-y-1/2 gap-4 overflow-y-auto rounded-xl border border-border bg-popover p-5 text-popover-foreground shadow-2xl sm:p-6",
  ),
  header: cva("flex flex-col gap-2"),
  title: cva("text-popover-foreground"),
  description: cva("text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-4 *:[a]:hover:text-foreground"),
  footer: cva("flex flex-wrap justify-end gap-2"),
  action: cva("", {
    variants: {
      asChild: {
        false: "focus-ring inline-flex min-h-9 min-w-9 items-center justify-center rounded-md border border-border bg-secondary px-3 py-1.5 text-sm font-medium text-secondary-foreground hover:bg-accent hover:text-accent-foreground disabled:cursor-not-allowed disabled:opacity-60 pointer-coarse:min-h-11 pointer-coarse:min-w-11",
      },
    },
    defaultVariants: { asChild: false },
  }),
};

const Dialog = DialogPrimitive.Root;
type DialogProps = ComponentPropsWithoutRef<typeof Dialog>;

type DialogTriggerProps = ComponentPropsWithoutRef<typeof DialogPrimitive.Trigger>;
type DialogTriggerRef = ComponentRef<typeof DialogPrimitive.Trigger>;

const DialogTrigger = forwardRef<DialogTriggerRef, DialogTriggerProps>((props, ref) => {
  // props
  const { asChild, className, ...rest } = props;

  // jsx
  return (
    <DialogPrimitive.Trigger
      data-slot="dialog-trigger"
      ref={ref}
      asChild={asChild}
      className={cn(styles.action({ asChild }), className)}
      {...rest}
    />
  );
});
DialogTrigger.displayName = "DialogTrigger";

type DialogCloseProps = ComponentPropsWithoutRef<typeof DialogPrimitive.Close>;
type DialogCloseRef = ComponentRef<typeof DialogPrimitive.Close>;

const DialogClose = forwardRef<DialogCloseRef, DialogCloseProps>((props, ref) => {
  // props
  const { asChild, className, ...rest } = props;

  // jsx
  return (
    <DialogPrimitive.Close
      data-slot="dialog-close"
      ref={ref}
      asChild={asChild}
      className={cn(styles.action({ asChild }), className)}
      {...rest}
    />
  );
});
DialogClose.displayName = "DialogClose";

type DialogContentRef = ComponentRef<typeof DialogPrimitive.Content>;
type DialogContentProps = ComponentPropsWithoutRef<typeof DialogPrimitive.Content>;

/** Restore focus for controlled dialogs opened outside DialogTrigger. */
const DialogContent = forwardRef<DialogContentRef, DialogContentProps>((props, ref) => {
  // props
  const { children, className, onOpenAutoFocus, onCloseAutoFocus, ...rest } = props;

  // hooks
  const previousFocus = useRef<HTMLElement | null>(null);

  // handlers
  const handleOpenAutoFocus: NonNullable<DialogContentProps["onOpenAutoFocus"]> = (event) => {
    const activeElement = document.activeElement;
    previousFocus.current = activeElement instanceof HTMLElement ? activeElement : null;
    onOpenAutoFocus?.(event);
  };

  const handleCloseAutoFocus: NonNullable<DialogContentProps["onCloseAutoFocus"]> = (event) => {
    onCloseAutoFocus?.(event);
    const target = previousFocus.current;
    if (!event.defaultPrevented && target?.isConnected && target !== document.body) {
      target.focus();
      if (document.activeElement === target) event.preventDefault();
    }
  };

  // jsx
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay data-slot="dialog-overlay" className={cn(styles.overlay())} />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        ref={ref}
        className={cn(styles.content(), className)}
        onOpenAutoFocus={handleOpenAutoFocus}
        onCloseAutoFocus={handleCloseAutoFocus}
        {...rest}
      >
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
});
DialogContent.displayName = "DialogContent";

type DialogHeaderRef = HTMLDivElement;
type DialogHeaderProps = ComponentPropsWithoutRef<"div">;

const DialogHeader = forwardRef<DialogHeaderRef, DialogHeaderProps>((props, ref) => {
  // props
  const { className, ...rest } = props;

  // jsx
  return <div ref={ref} data-slot="dialog-header" className={cn(styles.header(), className)} {...rest} />;
});
DialogHeader.displayName = "DialogHeader";

type DialogTitleRef = ComponentRef<typeof DialogPrimitive.Title>;
type DialogTitleProps = ComponentPropsWithoutRef<typeof DialogPrimitive.Title>;

const DialogTitle = forwardRef<DialogTitleRef, DialogTitleProps>((props, ref) => {
  // props
  const { className, asChild, children, ...rest } = props;

  // jsx
  return <DialogPrimitive.Title ref={ref} asChild data-slot="dialog-title" className={cn(styles.title(), className)} {...rest}>
    {asChild ? children : <Heading variant="plain">{children}</Heading>}
  </DialogPrimitive.Title>;
});
DialogTitle.displayName = "DialogTitle";

type DialogDescriptionRef = ComponentRef<typeof DialogPrimitive.Description>;
type DialogDescriptionProps = ComponentPropsWithoutRef<typeof DialogPrimitive.Description>;

const DialogDescription = forwardRef<DialogDescriptionRef, DialogDescriptionProps>((props, ref) => {
  // props
  const { className, ...rest } = props;

  // jsx
  return (
    <DialogPrimitive.Description ref={ref} data-slot="dialog-description" className={cn(styles.description(), className)} {...rest} />
  );
});
DialogDescription.displayName = "DialogDescription";

type DialogFooterRef = HTMLDivElement;
type DialogFooterProps = ComponentPropsWithoutRef<"div">;

const DialogFooter = forwardRef<DialogFooterRef, DialogFooterProps>((props, ref) => {
  // props
  const { className, ...rest } = props;

  // jsx
  return <div ref={ref} data-slot="dialog-footer" className={cn(styles.footer(), className)} {...rest} />;
});
DialogFooter.displayName = "DialogFooter";

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
};
export type {
  DialogCloseProps,
  DialogCloseRef,
  DialogContentProps,
  DialogContentRef,
  DialogDescriptionProps,
  DialogDescriptionRef,
  DialogFooterProps,
  DialogFooterRef,
  DialogHeaderProps,
  DialogHeaderRef,
  DialogProps,
  DialogTitleProps,
  DialogTitleRef,
  DialogTriggerProps,
  DialogTriggerRef,
};
