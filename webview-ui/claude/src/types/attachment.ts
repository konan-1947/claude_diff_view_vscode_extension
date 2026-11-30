/**
 * Attachment type definitions
 */

/**
 * Attachment preview (for UI display)
 */
export interface AttachmentPreview {
  id: string;
  fileName: string;
  fileSize: number;
  mediaType: string;
}

/**
 * Full attachment data (sent to the backend)
 */
export interface AttachmentPayload {
  fileName: string;
  mediaType: string;
  data: string; // base64 encoded (without the data:xxx prefix)
  fileSize?: number;
  /** a file that cannot go inline (binary, not an image or PDF): saved by the host, the message names this path */
  path?: string;
}

/**
 * Internal attachment data (includes the ID)
 */
export interface AttachmentItem extends AttachmentPayload {
  id: string;
  fileSize: number;
}

/**
 * Supported image MIME types
 */
export const IMAGE_MEDIA_TYPES = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
] as const;

/** Types the message can carry inline; any other file is sent as a saved path */
export function isInlineMediaType(mediaType: string): boolean {
  return (IMAGE_MEDIA_TYPES as readonly string[]).includes(mediaType)
    || mediaType === 'application/pdf'
    || mediaType === 'text/plain';
}

/**
 * Format a file size
 */
export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
}

/** A NUL byte in the first 8 KB means binary (same rule as the host's looksBinary) */
function looksBinary(base64: string): boolean {
  // 8 KB of bytes = 10924 base64 chars (rounded to a whole 4-char group)
  const head = atob(base64.slice(0, 10924));
  return head.indexOf('\0') !== -1;
}

/** base64 → text, read as UTF-8 (atob alone gives one char per byte) */
export function decodeBase64Utf8(base64: string): string {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}

/**
 * Convert a File object to an AttachmentItem
 */
export async function convertFileToAttachment(file: File): Promise<AttachmentItem> {
  // Read the file as base64
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

  // Parse the data URL: "data:image/png;base64,iVBORw0KGgo..."
  const [prefix, data] = dataUrl.split(',');
  const match = prefix.match(/data:([^;]+);base64/);
  let mediaType = (match ? match[1] : 'application/octet-stream').toLowerCase();

  // Only images, PDF and text/plain can be sent. The browser's type for code and
  // docs (.md text/markdown, .json, .ts video/mp2t, no extension → empty) is not
  // one of them, so any file that is not binary goes as text/plain.
  if (!(IMAGE_MEDIA_TYPES as readonly string[]).includes(mediaType)
    && mediaType !== 'application/pdf'
    && !looksBinary(data)) {
    mediaType = 'text/plain';
  }

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    fileName: file.name,
    mediaType,
    data, // plain base64 string (without the prefix)
    fileSize: file.size,
  };
}
