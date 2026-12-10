"use client";

import { Slider as SliderPrimitive } from "radix-ui";
import { forwardRef, type ComponentPropsWithoutRef, type ComponentRef } from "react";
import { cn, cva } from "../../utils/theme";

const styles = {
  root: cva(
    "relative flex h-9 min-w-0 touch-none items-center select-none data-[disabled]:opacity-60 data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-40 data-[orientation=vertical]:w-9 data-[orientation=vertical]:flex-col pointer-coarse:h-11 pointer-coarse:data-[orientation=vertical]:w-11",
  ),
  track: cva(
    "relative grow overflow-hidden rounded-full bg-input data-[orientation=horizontal]:h-1 data-[orientation=vertical]:w-1",
  ),
  range: cva(
    "absolute bg-primary data-[orientation=horizontal]:h-full data-[orientation=vertical]:w-full",
  ),
  thumb: cva(
    "focus-ring block size-4 shrink-0 rounded-full border border-primary bg-primary motion-safe:transition-colors hover:bg-foreground data-[disabled]:pointer-events-none",
  ),
};

type SliderRef = ComponentRef<typeof SliderPrimitive.Root>;
type SliderProps = Omit<ComponentPropsWithoutRef<typeof SliderPrimitive.Root>, "asChild" | "children">;

const Slider = forwardRef<SliderRef, SliderProps>((props, ref) => {
  // props
  const {
    value,
    defaultValue,
    className,
    "aria-label": label,
    "aria-labelledby": labelledBy,
    "aria-describedby": describedBy,
    "aria-valuetext": valueText,
    ...rest
  } = props;

  // render vars
  const thumbCount = value?.length ?? defaultValue?.length ?? 1;
  const multiple = thumbCount > 1;

  // jsx
  return (
    <SliderPrimitive.Root
      ref={ref}
      data-slot="slider"
      value={value}
      defaultValue={defaultValue}
      role={multiple ? "group" : undefined}
      aria-label={multiple ? label : undefined}
      aria-labelledby={multiple ? labelledBy : undefined}
      className={cn(styles.root(), className)}
      {...rest}
    >
      <SliderPrimitive.Track data-slot="slider-track" className={cn(styles.track())}>
        <SliderPrimitive.Range data-slot="slider-range" className={cn(styles.range())} />
      </SliderPrimitive.Track>
      {Array.from({ length: thumbCount }, (_, index) => (
        <SliderPrimitive.Thumb
          key={index}
          data-slot="slider-thumb"
          aria-label={multiple ? undefined : label}
          aria-labelledby={multiple ? undefined : labelledBy}
          aria-describedby={describedBy}
          aria-valuetext={multiple ? undefined : valueText}
          className={cn(styles.thumb())}
        />
      ))}
    </SliderPrimitive.Root>
  );
});
Slider.displayName = "Slider";

export { Slider };
export type { SliderProps, SliderRef };
