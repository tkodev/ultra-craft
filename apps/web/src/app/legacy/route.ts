/** The old direct bridge UI is unavailable in authenticated web deployments. */
export function GET() {
  return new Response('Use the authenticated Ultra Craft interface.', { status: 404 });
}
