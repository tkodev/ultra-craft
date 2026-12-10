import Fastify from 'fastify';
import { createServices, type Dependencies } from './services';
import { hasHttpPolicy } from './http';
import { registerWorkspaceRoutes } from './modules/workspace/controller';
import { registerConfigurationRoutes } from './modules/configuration/controller';
import { registerAutomationRoutes } from './modules/automation/controller';
import { registerSettingsRoutes } from './modules/settings/controller';
import { registerMarketplaceRoutes } from './modules/marketplace/controller';
import { registerConnectionRoutes } from './modules/connections/controller';
import { registerDeviceRoutes } from './modules/device/controller';

/** Builds the API and its owned runtimes without opening an HTTP listener. */
export function createApp(config: Parameters<typeof createServices>[0], dependencies: Dependencies = {}) {
  const app = Fastify({ logger: false, requestTimeout: 40_000, exposeHeadRoutes: false });
  const services = createServices(config, dependencies);
  // Read bytes once. Controllers validate JSON, and configuration imports retain exact bytes.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser('*', { parseAs: 'buffer' }, (_request, body, done) => done(null, body));
  app.addHook('onRequest', async (request, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff').header('Cache-Control', 'no-store');
    reply.header('Content-Security-Policy', "default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'self'");
    // Production always installs owner policy; standalone domain fixtures retain loopback guards.
    if (hasHttpPolicy(app)) return;
    const host = request.headers.host ?? '';
    if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) || request.headers['sec-fetch-site'] === 'cross-site'
      || (request.headers.origin && request.headers.origin !== `http://${host}`)
      || (request.url.split('?', 1)[0] === '/api/device/screen' && request.method === 'POST' && request.headers.origin !== `http://${host}`)) {
      return reply.code(403).send({ error: 'Local access only' });
    }
  });
  app.setErrorHandler((error, request, reply) => {
    const tooLarge = error instanceof Error && 'code' in error && error.code === 'FST_ERR_CTP_BODY_TOO_LARGE';
    const limitStatus = hasHttpPolicy(app) && request.url.split('?', 1)[0] === '/api/workspace/prepare-module' ? 413 : 400;
    return reply.code(tooLarge ? limitStatus : 503).send({ error: tooLarge ? 'Request too large' : 'The server is unavailable' });
  });
  for (const register of [registerWorkspaceRoutes, registerConfigurationRoutes, registerAutomationRoutes, registerSettingsRoutes, registerMarketplaceRoutes, registerConnectionRoutes]) app.register(async feature => register(feature, services));
  app.register(async feature => registerDeviceRoutes(feature, services, dependencies.captureDeviceScreen));
  app.setNotFoundHandler((request, reply) => {
    const path = request.url.split('?', 1)[0];
    const knownDomain = path === '/api/device/screen' || /^\/api\/(configuration|automation|settings|store|connections|workspace|native-project)(?:\/|$)/.test(path);
    return reply.code(knownDomain || request.method !== 'GET' ? 405 : 404).send();
  });
  app.addHook('onClose', async () => { services.connections.close(); services.configuration.close(); });
  return app;
}
