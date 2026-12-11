'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { Box, Eye, EyeOff, LogOut, ArrowRight } from 'lucide-react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { Heading, Button, Card, CardContent, Field, Input, cn, cva } from '@ultra-craft/ui';
import { accessCopy as copy } from '@/constants/access';
import { record, text } from '@/utils/records';
const styles = {
  root: cva('grid min-h-dvh place-items-center bg-background px-5 py-10 font-sans text-foreground'),
  card: cva('w-full max-w-sm'),
  content: cva('space-y-5 p-6 sm:p-8'),
  brand: cva('mb-7 flex items-center gap-2.5 text-sm font-medium'),
  mark: cva('size-5'),
  heading: cva('space-y-2'),
  note: cva('text-sm leading-relaxed text-muted-foreground'),
  footnote: cva('border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground'),
  error: cva('text-sm text-destructive'),
  row: cva('flex flex-wrap items-center gap-3'),
  password: cva('relative'),
  passwordInput: cva('pr-12'),
  reveal: cva('absolute inset-y-0 right-0 h-full rounded-l-none'),
  submit: cva('w-full justify-between'),
};
/** Read the public server mode before mounting protected workspace queries. */
export async function readRuntime() {
  const response = await fetch('/api/runtime');
  if (!response.ok) throw new Error(copy.unavailable);
  const value = record(await response.json());
  if (typeof value.authRequired !== 'boolean') throw new Error(copy.unavailable);
  return { authRequired: value.authRequired, setupRequired: value.setupRequired === true, mode: text(value.mode), capabilities: { macHostActions: record(value.capabilities).macHostActions === true } };
}
async function readSession() {
  const response = await fetch('/api/auth/get-session', { cache: 'no-store' });
  if (!response.ok) throw new Error(copy.unavailable);
  return await response.json() as { user: { email: string; name: string } } | null;
}
export function AccessGate({ children }: { children: ReactNode }) {
  // hooks
  const runtime = useQuery({ queryKey: ['runtime'], queryFn: readRuntime, retry: false });
  const session = useQuery({ queryKey: ['session'], queryFn: readSession, enabled: runtime.data?.authRequired === true && !runtime.data.setupRequired, retry: false, refetchOnWindowFocus: true, refetchInterval: 60_000 });
  const preferences = useQuery({ queryKey: ['preferences'], queryFn: async () => { const response = await fetch('/api/preferences'); if (!response.ok) throw new Error(copy.preferencesFailed); return record(await response.json()); }, enabled: runtime.data?.authRequired === false || Boolean(session.data), retry: false });
  useEffect(() => { const value = record(preferences.data?.preferences ?? preferences.data); const theme = value.theme; document.documentElement.dataset.theme = theme === 'light' || theme === 'system' ? theme : 'dark'; }, [preferences.data]);
  // jsx
  if (runtime.isPending || (runtime.data?.authRequired && !runtime.data.setupRequired && session.isPending)) return <div className={cn(styles.root())}><p role="status">{copy.loading}</p></div>;
  if (runtime.error || session.error) return (
    <div className={cn(styles.root())}>
      <Card className={cn(styles.card())}>
        <CardContent className={cn(styles.content())}>
          <p role="alert">{copy.unavailable}</p>
          <Button onClick={() => { void runtime.refetch(); if (runtime.data?.authRequired) void session.refetch(); }}>{copy.retry}</Button>
        </CardContent>
      </Card>
    </div>
  );
  if (runtime.data?.setupRequired) return <SignIn key="setup" setup />;
  if (runtime.data?.authRequired && !session.data) return <SignIn key="signin" />;
  return children;
}
function SignIn({ setup = false }: { setup?: boolean }) {
  // hooks
  const client = useQueryClient();
  const form = useForm<{ email: string; password: string }>({ defaultValues: { email: '', password: '' } });
  const [showPassword, setShowPassword] = useState(false);
  const signIn = useMutation({ retry: false, mutationFn: async () => {
    const { email, password } = form.getValues();
    const response = await fetch(setup ? '/api/auth/setup' : '/api/auth/sign-in/email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
    if (!response.ok) throw new Error(setup ? copy.setupFailed : copy.failed);
  }, onSuccess: async () => { form.resetField('password'); await Promise.all([client.invalidateQueries({ queryKey: ['session'] }), client.invalidateQueries({ queryKey: ['runtime'] })]); } });
  // handlers
  const submit = form.handleSubmit(() => { if (!signIn.isPending) signIn.mutate(); });
  // jsx
  return (
    <div className={cn(styles.root())}>
      <Card className={cn(styles.card())}>
        <CardContent asChild className={cn(styles.content())}>
          <form onSubmit={submit} noValidate>
            <div className={cn(styles.brand())}><Box aria-hidden="true" className={cn(styles.mark())} />{copy.brand}</div>
            <div className={cn(styles.heading())}><Heading as="h1" variant="page">{setup ? copy.setupTitle : copy.title}</Heading><p className={cn(styles.note())}>{setup ? copy.setupDescription : copy.description}</p></div>
            <Field label={copy.email} error={form.formState.errors.email?.message}>{(control) => <Input {...control} type="email" autoComplete="username" required disabled={signIn.isPending} {...form.register('email', { required: copy.emailRequired, pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: copy.emailInvalid } })} />}</Field>
            <Field label={copy.password} error={form.formState.errors.password?.message}>{(control) => <div className={cn(styles.password())}><Input {...control} className={cn(styles.passwordInput())} type={showPassword ? 'text' : 'password'} autoComplete={setup ? "new-password" : "current-password"} required minLength={setup ? 12 : undefined} maxLength={setup ? 128 : 1024} disabled={signIn.isPending} {...form.register('password', { required: copy.passwordRequired, minLength: { value: setup ? 12 : 1, message: copy.setupPasswordLength }, maxLength: { value: setup ? 128 : 1024, message: setup ? copy.setupPasswordLength : copy.passwordLength } })} /><Button variant="ghost" size="icon" className={cn(styles.reveal())} aria-label={showPassword ? copy.hidePassword : copy.showPassword} aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}</Button></div>}</Field>
            {signIn.error && <p role="alert" className={cn(styles.error())}>{signIn.error.message}</p>}
            <Button type="submit" className={cn(styles.submit())} disabled={signIn.isPending}>{signIn.isPending ? (setup ? copy.creating : copy.signingIn) : (setup ? copy.create : copy.signIn)}<ArrowRight aria-hidden="true" /></Button>
            <p className={cn(styles.footnote())}>{setup ? copy.setupHelp : copy.bootstrap}</p>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
export function SessionControl() {
  // hooks
  const runtime = useQuery({ queryKey: ['runtime'], queryFn: readRuntime });
  const client = useQueryClient();
  const logout = useMutation({ mutationFn: async () => { const response = await fetch('/api/auth/sign-out', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); if (!response.ok) throw new Error(copy.unavailable); }, retry: false, onSuccess: async () => { await client.cancelQueries(); client.setQueryData(['session'], null); client.removeQueries({ predicate: (query) => query.queryKey[0] !== 'session' && query.queryKey[0] !== 'runtime' }); } });
  // jsx
  return runtime.data?.authRequired ? <div className={cn(styles.row())}><Button variant="ghost" size="icon" title={copy.signOut} aria-label={copy.signOut} disabled={logout.isPending} onClick={() => logout.mutate()}><LogOut aria-hidden="true" /></Button>{logout.error && <p role="alert" className={cn(styles.error())}>{logout.error.message}</p>}</div> : null;
}
