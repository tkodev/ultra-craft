import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { cn, cva } from "../../utils/theme";

const styles = {
  root: cva(
    "focus-ring min-h-24 min-w-0 resize-y rounded-md border border-input bg-background px-3 py-2 text-base text-foreground placeholder:text-muted-foreground motion-safe:transition-colors disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-destructive pointer-fine:text-sm",
  ),
};

type TextareaRef = HTMLTextAreaElement;
type TextareaProps = ComponentPropsWithoutRef<"textarea">;

const Textarea = forwardRef<TextareaRef, TextareaProps>((props, ref) => {
  // props
  const { className, ...rest } = props;

  // jsx
  return <textarea ref={ref} data-slot="textarea" className={cn(styles.root(), className)} {...rest} />;
});
Textarea.displayName = "Textarea";

export { Textarea };
export type { TextareaProps, TextareaRef };
