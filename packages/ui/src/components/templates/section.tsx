import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { cn, cva, type VariantProps } from "../../utils/theme";

const styles = {
  root: cva("min-w-0"),
  inner: cva("mx-auto min-w-0", {
    variants: {
      width: {
        full: "max-w-none",
        sm: "max-w-3xl",
        md: "max-w-5xl",
        lg: "max-w-7xl",
      },
    },
    defaultVariants: { width: "full" },
  }),
};

type SectionRef = HTMLElement;
type SectionProps = ComponentPropsWithoutRef<"section"> &
  VariantProps<typeof styles.inner> & { innerClassName?: string };

const Section = forwardRef<SectionRef, SectionProps>((props, ref) => {
  // props
  const { children, className, innerClassName, width, ...rest } = props;

  // jsx
  return (
    <section ref={ref} className={cn(styles.root(), className)} {...rest}>
      <div className={cn(styles.inner({ width }), innerClassName)}>{children}</div>
    </section>
  );
});
Section.displayName = "Section";

export { Section };
export type { SectionProps, SectionRef };
