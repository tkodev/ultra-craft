export const publicErrors = new Set([
          'Text entry requires macOS Accessibility access for Ultra Craft’s text-input helper or the app launching Ultra Craft. Grant access in System Settings, then enable text entry again.',
          'Build the text-entry helper with node scripts/build-host-text.mjs before enabling text entry.',
          'Apply a supported host-action button first, then enable its matching action type.',
          'Text entry is supported only on macOS',
          'Build the macOS metrics helper with node scripts/build-host-metrics.mjs before enabling metrics',
          'Apply a native host metrics widget before enabling metrics',
          'Native host metrics currently require macOS',
          'Mac metrics require a local macOS server',
        ]);
