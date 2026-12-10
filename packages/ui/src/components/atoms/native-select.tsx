import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { ChevronDown } from "lucide-react";
import { cn, cva } from "../../utils/theme";

const styles = {
  wrapper: cva("relative inline-grid min-w-0"),
  icon: cva("pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground peer-disabled:opacity-60 forced-colors:hidden"),
  root: cva(
    "peer focus-ring min-h-9 min-w-0 rounded-md border border-input bg-background px-3 py-1.5 text-base text-foreground selection:bg-primary selection:text-primary-foreground motion-safe:transition-colors disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-destructive pointer-fine:text-sm pointer-coarse:min-h-11",
    { variants: { dropdown: { true: "w-full appearance-none pe-9 forced-colors:appearance-auto", false: "" } } },
  ),
};

type NativeSelectRef = HTMLSelectElement;
type NativeSelectProps = ComponentPropsWithoutRef<"select">;

/** Keep sizing, classes and refs on the native control, including for list boxes. */
const NativeSelect = forwardRef<NativeSelectRef, NativeSelectProps>((props, ref) => {
  // props
  const { className, ...rest } = props;

  // render vars
  const dropdown = !props.multiple && (props.size === undefined || props.size <= 1);
  const control = <select ref={ref} data-slot="native-select" className={cn(styles.root({ dropdown }), className)} {...rest} />;

  // jsx
  return dropdown ? <span data-slot="native-select-wrapper" className={cn(styles.wrapper())}>
    {control}
    <ChevronDown aria-hidden="true" className={cn(styles.icon())} />
  </span> : control;
});
NativeSelect.displayName = "NativeSelect";

export { NativeSelect, NativeSelect as Select };
export type {
  NativeSelectProps,
  NativeSelectRef,
  NativeSelectProps as SelectProps,
  NativeSelectRef as SelectRef,
};
