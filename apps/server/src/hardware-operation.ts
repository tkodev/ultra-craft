import type { ServerResponse } from 'node:http';

type Operation = { target: string; kind: string; recovery?: boolean };
type Outcome = { finished: boolean; status: number; applicationUncertain: boolean; flush(): void };

const routes = new Map<string, Omit<Operation, 'kind'>>([
  ['/api/automation/deploy', { target: 'corebar-automation' }],
  ['/api/automation/restore', { target: 'corebar-automation', recovery: true }],
  ['/api/automation/verify', { target: 'corebar-automation', recovery: true }],
  ['/api/workspace/deploy', { target: 'corebar-profiles' }],
  ['/api/workspace/restore', { target: 'corebar-profiles', recovery: true }],
  ['/api/workspace/select-profile', { target: 'corebar-profiles' }],
  ['/api/settings/restart', { target: 'corebar-restart' }],
  ['/api/device/check', { target: 'corebar-restart', recovery: true }],
  ['/api/settings/screensaver', { target: 'corebar-screensaver' }],
  ['/api/settings/restore-screensaver', { target: 'corebar-screensaver', recovery: true }],
  ['/api/settings/sensitivity', { target: 'corebar-sensitivity' }],
  ['/api/settings/restore-sensitivity', { target: 'corebar-sensitivity', recovery: true }],
  ['/api/store/install', { target: 'corebar-apps' }],
  ['/api/store/uninstall', { target: 'corebar-apps' }],
  ['/api/store/inspect', { target: 'corebar-apps', recovery: true }],
]);

const moduleOperations = new Map<string, Omit<Operation, 'kind'>>([
  ['apply-vivo', { target: 'corebar-vivo' }],
  ['restore-vivo', { target: 'corebar-vivo', recovery: true }],
  ['verify-vivo', { target: 'corebar-vivo', recovery: true }],
  ['recheck-vivo', { target: 'corebar-vivo', recovery: true }],
  ['discover-wired', { target: 'corebar-discovery' }],
  ['stop-discovery', { target: 'corebar-discovery', recovery: true }],
]);

const uncertainPhases = new Set<unknown>([
  'applying', 'uncertain', 'recovery-required', 'verification-required',
  'awaiting-verification', 'awaiting-restore-verification',
]);

function record(value: unknown) {
  return value && typeof value === 'object' ? value as Record<string, unknown> : null;
}

export function hardwareOperation(path: string, input?: unknown): Operation | null {
  if (path === '/api/workspace/prepare-module') {
    const kind = record(input)?.operation;
    if (typeof kind !== 'string') return null;
    const operation = moduleOperations.get(kind);
    return operation ? { ...operation, kind } : null;
  }
  const operation = routes.get(path);
  return operation ? { ...operation, kind: path.slice('/api/'.length) } : null;
}

function requiresRecovery(kind: string, payload: unknown) {
  const result = record(payload);
  if (!result) return false;
  if (kind === 'device/check') return result.state !== 'authenticated';

  const job = record(result.job);
  if (kind === 'store/inspect' && job?.state === 'uncertain') {
    const observed = record(job.observed)?.status;
    return observed !== 'INSTALLED' && observed !== 'NOT_INSTALLED';
  }
  return [result, record(result.vivoDeployment), job].some((state) =>
    uncertainPhases.has(state?.state) || uncertainPhases.has(state?.phase));
}

/** Observes only the bounded JSON outcome from a guarded legacy operation. */
export async function observeOutcome(response: ServerResponse, operation: Operation, run: () => Promise<void>): Promise<Outcome> {
  const end = response.end;
  let applicationUncertain = false;
  let pendingEnd: unknown[] | undefined;
  response.end = (...args: unknown[]) => {
    const chunk = args[0];
    if (typeof chunk === 'string' && Buffer.byteLength(chunk) <= 4 * 1024 * 1024) {
      try {
        applicationUncertain = requiresRecovery(operation.kind, JSON.parse(chunk));
      } catch {
        // Status and stream completion still cover transport failures.
      }
    }
    pendingEnd = args;
    return response;
  };
  try {
    await run();
    return {
      finished: pendingEnd !== undefined,
      status: response.statusCode,
      applicationUncertain,
      flush() {
        if (pendingEnd && !response.destroyed) Reflect.apply(end, response, pendingEnd);
        else if (!response.writableEnded) response.destroy();
      },
    };
  } finally {
    response.end = end;
  }
}
