import { createNativeMetricsRuntime } from './native-metrics.mjs';

export function createMacMetricsRuntime({ device, workspace, macMetricsAvailable = true, createRuntime = createNativeMetricsRuntime }) {
  let runtime = null, transition = Promise.resolve(), closed = false;

  function serialize(operation) {
    const result = transition.then(operation);
    transition = result.catch(() => {});
    return result;
  }

  const status = () => runtime?.status() ?? { enabled: false, working: false };
  return {
    status,
    start(input = {}) {
      return serialize(async () => {
        if (closed) throw new Error('Metrics runtime is closed');
        if (input.source != null && input.source !== 'mac') throw new Error('Choose a supported metrics source');
        if (!macMetricsAvailable) throw new Error('Mac metrics require a local macOS server');
        if (runtime?.status().enabled) throw new Error('Metrics are already enabled');

        runtime?.close();
        const next = createRuntime({
          device,
          serialNo: () => workspace.deviceIdentity(),
          allowedTypes: () => workspace.allowedMetricTypes(),
        });
        runtime = next;
        try {
          return await next.start();
        } catch (error) {
          next.close();
          throw error;
        }
      });
    },
    stop() {
      return serialize(() => {
        runtime?.stop();
        return status();
      });
    },
    close() {
      closed = true;
      runtime?.close();
      return serialize(() => runtime?.close());
    },
  };
}
