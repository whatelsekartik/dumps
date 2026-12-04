export const DRIVE_FOLDER_ID = '1GHJk-KpZjyaSd5uhtyaid9S0ntYfFc8s';
export const DRIVE_FOLDER_URL =
  'https://drive.google.com/drive/folders/1GHJk-KpZjyaSd5uhtyaid9S0ntYfFc8s?usp=drive_link';

export interface GalleryPhoto {
  id: string;
  /** Primary CORS-enabled WebGL image URL */
  image: string;
  /** Automatic fallback URLs if primary fails or is rate-limited */
  fallbacks: string[];
  /** Lightweight thumbnail URL for the contact sheet grid */
  thumbnail: string;
  /** High-resolution URL for the full-screen lightbox */
  fullUrl: string;
  /** Always empty for strict zero-text gallery rendering */
  text: string;
}

/**
 * Verified photo file IDs inside Google Drive folder:
 * https://drive.google.com/drive/folders/1GHJk-KpZjyaSd5uhtyaid9S0ntYfFc8s?usp=drive_link
 * (Filtered strictly to image files; non-image .mp4 video entries excluded.)
 */
const VERIFIED_DRIVE_IMAGE_IDS: readonly string[] = [
  '1WKdfyXDhL6UQd5vUH7Wf7BUcTI4izzRu',
  '1HmyQDNxVGgMmWDa-nFcBmwWZLapF6T7y',
  '1gVI355Qx6Kr5qG8wglr2U7DQOfw9hIHS',
  '1m71DQDWAHkGSwOQAUwJdEdP7DXTffxOq',
  '1kEQh3RFkKo29PK8VPw_IP112eXPqkOCt',
  '1e78By1YMEepWEjcfnZs1Sm0fF7yUYntx',
  '15wdtq6yeQegsf8TlVK6m2rEm6f-mFckN',
  '1W-tcILlopfqIsmMx6IvzV9bRjuUT3RLf',
  '1j7vacn2f4FQ_sZy-Al0cXP4nPXpTa7gS',
  '1MtxA645Fk5JC5tDkbptaoyatjPmjqPHq',
  '1PvniYcz8VVLkaGG14O0ftosVfplSj7DL',
  '1KCAcop2yNjio3FmilkSbcoh3AItoasfE',
  '1LzpIH17Wns122rR8-GKXF05Yw4mZsoha',
  '1QGZ4JRMZwLzMv8pX9Sk-4tTeixnvtRpa',
  '14OjhGs2upVSFRc0Gvxy2J6I9bHnMF899',
  '1p6shL4wqukN-bldpjvLp4v2UfBA7SYgc',
  '11p_ovU41gEffWEga97sOenYK_T7LhZc7',
  '1IsRlayxEdVeDI78uYXlpZsHd3-VXsjQ0',
  '1UH_iJEAALW_E4DdcS8-t5pBWBMxWUk46',
  '1vAQ-JJpY8fnuGmppkzhCi_NQs7_pm6dU',
  '1Sy8nloRl9b3iZHCHB-M_CLxO-Qqfwrw3',
  '1j7hUshd6FxNi5kmy6cTJM-1qz-FFwa-z',
  '1IXsCiDUz02C0ZpAqpPKogqUOVLkF1ra8',
  '1TzRfXiCWwdeejPjmYQ1k677QI-XEU0MI',
  '1Uswo5jq2fVqiL8fOJ9Ki-84WdTVzEr2A',
  '1hMswTCWq1dJ3I4dtj20cn8hLBhNiA-Dt'
];

const VIDEO_OR_NON_IMAGE_EXT = /\.(mp4|mov|m4v|webm|avi|mkv|3gp|pdf|zip|txt|doc|docx|xls|xlsx|mp3|wav|m4a)$/i;
const IMAGE_EXT = /\.(jpe?g|png|webp|gif|avif|bmp|heic|heif)$/i;

/**
 * Builds direct CORS-enabled Google FIFE CDN URLs (`lh3.googleusercontent.com`)
 * with WebP proxy fallbacks so WebGL textures load cleanly with `crossOrigin = "anonymous"`.
 */
export function buildDrivePhoto(fileId: string): GalleryPhoto {
  const directCard = `https://lh3.googleusercontent.com/d/${fileId}=w960`;
  const directThumb = `https://lh3.googleusercontent.com/d/${fileId}=w520`;
  const directFull = `https://lh3.googleusercontent.com/d/${fileId}=w1800`;

  const proxyCard = `https://wsrv.nl/?url=${encodeURIComponent(directCard)}&output=webp&q=85`;
  const proxyUc = `https://wsrv.nl/?url=${encodeURIComponent(
    `https://drive.google.com/thumbnail?id=${fileId}&sz=w1200`
  )}&w=960&output=webp`;

  return {
    id: fileId,
    image: directCard,
    fallbacks: [proxyCard, proxyUc],
    thumbnail: directThumb,
    fullUrl: directFull,
    text: ''
  };
}

/**
 * Initial instant-load photos from the single referenced Google Drive folder.
 */
export const INITIAL_DRIVE_PHOTOS: GalleryPhoto[] = VERIFIED_DRIVE_IMAGE_IDS.map(buildDrivePhoto);

/**
 * Extracts image-only file IDs from Google Drive's public embeddedfolderview HTML.
 */
function parseImageFileIdsFromHtml(html: string): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();

  const entryRegex =
    /id=["']entry-([a-zA-Z0-9_-]{20,})["'][\s\S]*?class=["']flip-entry-title["'][^>]*>([^<]*)<\/div>/g;
  let match: RegExpExecArray | null;

  while ((match = entryRegex.exec(html)) !== null) {
    const id = match[1];
    const title = (match[2] || '').trim();
    if (!id || id === DRIVE_FOLDER_ID || seen.has(id)) continue;

    // Exclude videos & documents; keep image extensions (or files without an explicit non-image ext)
    if (VIDEO_OR_NON_IMAGE_EXT.test(title)) continue;
    if (title.includes('.') && !IMAGE_EXT.test(title)) continue;

    seen.add(id);
    ids.push(id);
  }

  return ids;
}

/**
 * Silently checks the live public Google Drive folder for any added or removed photos.
 * Returns `null` if offline/unreachable or if the photo list hasn't changed.
 */
export async function fetchLiveDriveFolderPhotos(
  currentIds: string[]
): Promise<GalleryPhoto[] | null> {
  const targetUrl = `https://drive.google.com/embeddedfolderview?id=${DRIVE_FOLDER_ID}#list`;
  const relays = [
    `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`,
    `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(targetUrl)}`
  ];

  for (const endpoint of relays) {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 7000);
      const res = await fetch(endpoint, { signal: controller.signal });
      window.clearTimeout(timer);

      if (!res.ok) continue;
      const html = await res.text();
      const liveIds = parseImageFileIdsFromHtml(html);

      if (liveIds.length === 0) continue;

      const isIdentical =
        liveIds.length === currentIds.length &&
        liveIds.every((id, idx) => id === currentIds[idx]);

      if (isIdentical) return null;
      return liveIds.map(buildDrivePhoto);
    } catch {
      // Silently try next relay
    }
  }

  return null;
}
