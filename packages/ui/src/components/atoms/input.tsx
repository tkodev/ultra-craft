import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { cn, cva } from "../../utils/theme";

const styles = {
  root: cva(
    "focus-ring min-h-9 min-w-0 rounded-md border border-input bg-background px-3 py-1.5 text-base text-foreground placeholder:text-muted-foreground motion-safe:transition-colors disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-destructive pointer-fine:text-sm pointer-coarse:min-h-11 file:me-3 file:min-h-9 file:border-0 file:bg-transparent file:font-medium file:text-foreground pointer-coarse:file:min-h-11",
    {
      variants: {
        file: { true: "py-0" },
      },
    },
  ),
};

type InputRef = HTMLInputElement;
type InputProps = ComponentPropsWithoutRef<"input">;

const Input = forwardRef<InputRef, InputProps>((props, ref) => {
  // props
  const { type, className, ...rest } = props;

  // jsx
  return (
    <input
      ref={ref}
      data-slot="input"
      type={type}
      className={cn(styles.root({ file: type === "file" }), className)}
      {...rest}
    />
  );
});
Input.displayName = "Input";

export { Input };
export type { InputProps, InputRef };
