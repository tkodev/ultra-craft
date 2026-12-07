if (['/widget', '/experiments'].includes(location.pathname)) {
  await import('./telemetry.mjs');
} else if (location.pathname === '/automation') {
  const {mountAutomation}=await import('./automation.mjs');mountAutomation(document.getElementById('app'));
} else if (location.pathname === '/configuration') {
  const {mountConfiguration}=await import('./configuration.mjs');mountConfiguration(document.getElementById('app'));
} else if (location.pathname === '/device') {
  const {mountDevicePage}=await import('./device-page.mjs');mountDevicePage(document.getElementById('app'));
} else if (location.pathname === '/settings') {
  const {mountSettings}=await import('./settings.mjs');mountSettings(document.getElementById('app'));
} else if (['/store','/marketplace'].includes(location.pathname)) {
  const {mountStore}=await import('./store.mjs');mountStore(document.getElementById('app'));
} else {
  const { mountWorkspace } = await import('./native-workspace.mjs');
  mountWorkspace(document.getElementById('app'));
}
