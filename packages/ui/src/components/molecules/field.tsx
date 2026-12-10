import { forwardRef, useId, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { cn, cva } from "../../utils/theme";

const styles = {
  root: cva("grid min-w-0 gap-1.5"),
  label: cva("text-sm font-medium text-foreground"),
  description: cva("text-meta text-muted-foreground"),
  error: cva("text-sm text-destructive"),
};

type FieldRef = HTMLDivElement;
type FieldControlProps = {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
};
type FieldProps = Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  label: ReactNode;
  description?: ReactNode;
  error?: ReactNode;
  children: (controlProps: FieldControlProps) => ReactNode;
};

/** Associate one native control with its label and any supporting messages. */
const Field = forwardRef<FieldRef, FieldProps>((props, ref) => {
  // props
  const { id, children, label, description, error, className, ...rest } = props;

  // hooks
  const generatedId = useId();

  // render vars
  const controlId = id ?? generatedId;
  const descriptionId = description ? `${controlId}-description` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  const describedBy = [descriptionId, errorId].filter(Boolean).join(" ") || undefined;

  // jsx
  return (
    <div ref={ref} className={cn(styles.root(), className)} {...rest}>
      <label htmlFor={controlId} className={cn(styles.label())}>{label}</label>
      {children({ id: controlId, "aria-describedby": describedBy, "aria-invalid": errorId ? true : undefined })}
      {descriptionId && <div id={descriptionId} className={cn(styles.description())}>{description}</div>}
      {errorId && <div id={errorId} className={cn(styles.error())} role="alert">{error}</div>}
    </div>
  );
});
Field.displayName = "Field";

export { Field };
export type { FieldControlProps, FieldProps, FieldRef };
