import { proxyBridge } from '../../../server/bridge-proxy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function handle(request: Request) {
  return proxyBridge(request);
}

export { handle as GET, handle as HEAD, handle as POST };
