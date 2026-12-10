/** Narrow extension records without discarding unsupported data in storage. */
export function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
/** Read records from an optional capability list. */
export function records(value: unknown): Record<string, unknown>[] { return Array.isArray(value) ? value.map(record) : []; }
/** Display a scalar while leaving unknown values unavailable. */
export function text(value: unknown, fallback = ''): string { return typeof value === 'string' || typeof value === 'number' ? String(value) : fallback; }
/** Read a finite numeric capability. */
export function numeric(value: unknown, fallback = 0): number { return typeof value === 'number' && Number.isFinite(value) ? value : fallback; }
/** Read a PNG file without sending filesystem paths or non-image files. */
export async function pngBase64(file: File): Promise<string> {
  if (file.size > 512 * 1024 || !file.size) throw new Error('Choose a PNG smaller than 512 KiB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if ([137,80,78,71,13,10,26,10].some((value,index) => bytes[index] !== value)) throw new Error('Choose a valid PNG image.');
  let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
