// ADR-201: rules for recalled-question images. Pure: no storage, UI or provider code.
export const ASSET_PATH = /^assets\/IMG-[0-9a-f]{12,40}\.(jpe?g|png|webp|gif)$/;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const EXT = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };

// Storage key for an asset path: the file name under recalled/.
export const objectKey = (assetPath) => 'recalled/' + assetPath.slice('assets/'.length);

// The file's real type from its first bytes; null when it is not one of the four image types.
export function sniffImageType(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38 && (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61) return 'image/gif';
  if (b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}

// Checks an upload: the path must be a recalled asset path, the bytes a real image whose type matches the
// file extension, within the size limit. Returns { mimeType } or { error }.
// ADR-207: `anyType` (a replacement of a flagged image) accepts any of the four types whatever the extension;
// the stored type, not the path, decides how it is served.
export function checkImageUpload(assetPath, bytes, { anyType = false } = {}) {
  if (typeof assetPath !== 'string' || !ASSET_PATH.test(assetPath)) return { error: 'recalled_image_path_invalid' };
  const size = bytes?.byteLength ?? 0;
  if (size < 1 || size > MAX_IMAGE_BYTES) return { error: 'recalled_image_size_invalid' };
  const sniffed = sniffImageType(bytes);
  if (!sniffed || (!anyType && sniffed !== EXT[assetPath.split('.').pop()])) return { error: 'recalled_image_type_mismatch' };
  return { mimeType: sniffed };
}

// ADR-207: a path for a new owner-added image, from its content hash, so the same file is stored once.
const EXT_OF = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
export function newImagePath(sha256Hex, mimeType) {
  if (!/^[0-9a-f]{64}$/.test(sha256Hex) || !EXT_OF[mimeType]) return null;
  return `assets/IMG-${sha256Hex.slice(0, 20)}.${EXT_OF[mimeType]}`;
}
export const MAX_IMAGES_PER_ROLE = 6;

// Every image a recalled document refers to, in display order.
export function documentImages(doc) {
  return [...doc.questionImages.map((p, i) => ({ role: 'prompt', position: i, assetPath: p })),
    ...doc.explanationImages.map((p, i) => ({ role: 'explanation', position: i, assetPath: p }))];
}
