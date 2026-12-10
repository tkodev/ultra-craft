import { isIP } from 'node:net';
import { createBoundedZip, validateWidgetAssetArchive, readBoundedZip } from '../workspace/native-assets.mjs';

// LineOS reloads the homescreen after ZIP processing, even with no entries.
// isFull defaults to true on the device; always disable asset deletion.
export async function refreshCorebarProfiles(host, { fetchImpl = fetch, archive = createBoundedZip(new Map()) } = {}) {
  if (isIP(host) !== 4) throw new Error('Invalid CoreBAR address');
  archive = validateWidgetAssetArchive(archive);
  const imageCount = readBoundedZip(archive).size;
  const body = new FormData();
  body.append('file', new Blob([archive], { type: 'application/zip' }), 'core_bar_assets.zip');
  const response = await fetchImpl(`http://${host}:8080/upload/zip?isFull=false`, {
    method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('CoreBAR homescreen refresh failed');
  const chunks = []; let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 10000) throw new Error('Invalid CoreBAR refresh response');
    chunks.push(chunk);
  }
  const result = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  // UploadServiceIns returns the number of image files extracted, including zero.
  if (result.state !== 200 || result.data !== imageCount) throw new Error('CoreBAR homescreen refresh failed');
}
