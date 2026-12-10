'use client';

import { forwardRef, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import {
  Button, Checkbox, Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle,
  DialogTrigger, Field, Input, Select, cn, cva,
} from '@ultra-craft/ui';
import { secondaryControlsCopy as copy } from '@/constants/secondary-controls';
import { record as readObject, text as readText } from '@/utils/records';

const styles = {
  control: cva('w-full'),
  check: cva('flex min-h-11 items-center gap-3 text-sm'),
  error: cva('text-sm text-destructive'),
};

type TextFieldProps = ComponentPropsWithoutRef<typeof Input> & { label: ReactNode; description?: ReactNode; error?: string };
type ChoiceOption = { value: string; label: string };
type ChoiceFieldProps = Omit<ComponentPropsWithoutRef<typeof Select>, 'children'> & {
  label: ReactNode;
  options: ChoiceOption[];
  placeholder?: string;
  error?: string;
};
type CheckFieldProps = ComponentPropsWithoutRef<typeof Checkbox> & { label: ReactNode };

const TextField = forwardRef<HTMLInputElement, TextFieldProps>((props, ref) => {
  // props
  const { id, label, description, error, className, ...rest } = props;

  // jsx
  return (
    <Field id={id} label={label} description={description} error={error} className={className}>
      {(field) => <Input ref={ref} {...field} className={cn(styles.control())} {...rest} />}
    </Field>
  );
});
TextField.displayName = 'TextField';

const ChoiceField = forwardRef<HTMLSelectElement, ChoiceFieldProps>((props, ref) => {
  // props
  const { id, label, options, placeholder, error, className, ...rest } = props;

  // jsx
  return (
    <Field id={id} label={label} error={error} className={className}>
      {(field) => (
        <Select ref={ref} {...field} className={cn(styles.control())} {...rest}>
          {placeholder !== undefined && <option value="" disabled>{placeholder}</option>}
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </Select>
      )}
    </Field>
  );
});
ChoiceField.displayName = 'ChoiceField';

const CheckField = forwardRef<HTMLButtonElement, CheckFieldProps>((props, ref) => {
  // props
  const { label, className, ...rest } = props;

  // jsx
  return <label className={cn(styles.check(), className)}><Checkbox ref={ref} {...rest} />{label}</label>;
});
CheckField.displayName = 'CheckField';

type ConfirmOperationProps = {
  label: string;
  explanation: string;
  disabled?: boolean;
  variant?: 'default' | 'secondary' | 'destructive';
  icon?: ReactNode;
  onConfirm: () => Promise<unknown>;
  children?: ReactNode;
};

const ConfirmOperation = forwardRef<HTMLButtonElement, ConfirmOperationProps>((props, ref) => {
  // props
  const { label, explanation, disabled, variant = 'secondary', icon, onConfirm, children } = props;

  // hooks
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  // handlers
  async function confirm() {
    if (pending || disabled) return;
    setPending(true);
    setError('');
    try {
      await onConfirm();
      setOpen(false);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setPending(false);
    }
  }

  // jsx
  return (
    <Dialog open={open} onOpenChange={(next) => { setError(''); setOpen(next); }}>
      <DialogTrigger asChild><Button ref={ref} variant={icon ? 'ghost' : variant} size={icon ? 'icon' : 'default'} aria-label={icon ? label : undefined} disabled={disabled || pending}>{icon ?? label}</Button></DialogTrigger>
      <DialogContent>
        <DialogTitle>{label}</DialogTitle>
        <DialogDescription>{explanation}</DialogDescription>
        {children}
        {error && <p role="alert" className={cn(styles.error())}>{error}</p>}
        <DialogFooter>
          <DialogClose asChild><Button variant="secondary">{copy.cancel}</Button></DialogClose>
          <Button variant={variant} disabled={disabled || pending} onClick={() => { void confirm(); }}>
            {pending ? copy.working : label}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
});
ConfirmOperation.displayName = 'ConfirmOperation';

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'The bridge could not complete this operation.';
}

function readOptions(value: unknown): ChoiceOption[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const option = readObject(item);
    return typeof option.value === 'string' && typeof option.label === 'string'
      ? [{ value: option.value, label: option.label }]
      : [];
  });
}

export { CheckField, ChoiceField, ConfirmOperation, TextField, errorMessage, readObject, readOptions, readText };
export type { ChoiceOption };
