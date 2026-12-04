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
 * Photo file IDs inside Google Drive folder (manually synced 2026-12-04):
 * https://drive.google.com/drive/folders/1GHJk-KpZjyaSd5uhtyaid9S0ntYfFc8s?usp=drive_link
 * 34 images in folder order; the 13 .mp4/.mov video entries are excluded.
 * The live scrape (fetchLiveDriveFolderPhotos) still tries to keep this fresh,
 * but this seed is the source of truth when the CORS relays are unreachable.
 */
const VERIFIED_DRIVE_IMAGE_IDS: readonly string[] = [
  '1gVI355Qx6Kr5qG8wglr2U7DQOfw9hIHS', // 20261030_165030.jpg,
  '1m71DQDWAHkGSwOQAUwJdEdP7DXTffxOq', // 20261030_173239.jpg,
  '1kEQh3RFkKo29PK8VPw_IP112eXPqkOCt', // 20261102_165652.jpg,
  '1e78By1YMEepWEjcfnZs1Sm0fF7yUYntx', // 20261102_165720.jpg,
  '15wdtq6yeQegsf8TlVK6m2rEm6f-mFckN', // 20261102_165721.jpg,
  '1W-tcILlopfqIsmMx6IvzV9bRjuUT3RLf', // 20261104_111358.jpg,
  '1j7vacn2f4FQ_sZy-Al0cXP4nPXpTa7gS', // 20261104_111406.jpg,
  '1MtxA645Fk5JC5tDkbptaoyatjPmjqPHq', // 20261104_111508.jpg,
  '1PvniYcz8VVLkaGG14O0ftosVfplSj7DL', // 20261104_111511.jpg,
  '1KCAcop2yNjio3FmilkSbcoh3AItoasfE', // 20261104_125544.jpg,
  '1LzpIH17Wns122rR8-GKXF05Yw4mZsoha', // 20261126_123927.jpg,
  '1QGZ4JRMZwLzMv8pX9Sk-4tTeixnvtRpa', // 20261126_195139.jpg,
  '14OjhGs2upVSFRc0Gvxy2J6I9bHnMF899', // 20261126_195146.jpg,
  '1p6shL4wqukN-bldpjvLp4v2UfBA7SYgc', // IMG-20261031-WA0021.jpg,
  '11p_ovU41gEffWEga97sOenYK_T7LhZc7', // IMG-20261101-WA0054.jpg,
  '1IsRlayxEdVeDI78uYXlpZsHd3-VXsjQ0', // IMG-20261102-WA0017.jpg,
  '1UH_iJEAALW_E4DdcS8-t5pBWBMxWUk46', // IMG-20261106-WA0000.jpg,
  '1vAQ-JJpY8fnuGmppkzhCi_NQs7_pm6dU', // IMG-20261203-WA0021.jpg,
  '1Sy8nloRl9b3iZHCHB-M_CLxO-Qqfwrw3', // IMG-20261203-WA0022.jpg,
  '1j7hUshd6FxNi5kmy6cTJM-1qz-FFwa-z', // IMG-20261203-WA0024.jpg,
  '1xDPYPksOBNKTD_2VdjmVE4jjIr9I7zOF', // IMG_1384.jpeg,
  '1748rkYjBWfcZMUxreX23DgWBgerLcyT1', // IMG_1385.jpeg,
  '1q-md-IYzJsA993xDoazsCGReyMyGZymc', // IMG_1389.jpeg,
  '1EX0Mf9jEffNejiQrXNEjLlZ9sMnf0jHD', // IMG_1390.jpeg,
  '1RFn-zvPnFh0pfVrmXy6NMEO1XJXmgZzc', // IMG_1391.jpeg,
  '1nE0eBJsRK15r-0643SWgdNs6_0IE0xOa', // IMG_1392.jpeg,
  '1l8Lb_o-d_nonGVZO64C6Is9SFjAVQAJP', // IMG_1393.jpeg,
  '1qRPuyN3SDNPLzcqKrP2wU-QLxanOKGZV', // IMG_1394.jpeg,
  '1a-c3Sottkjng_1FZ2TVW1N9kb0_XLcmb', // IMG_1670.jpeg,
  '1rOdai8iQ8l71BLnp6t3t7IUSpVPl1gYJ', // IMG_20261201_203733.jpg,
  '1IXsCiDUz02C0ZpAqpPKogqUOVLkF1ra8', // Screenshot_20261105_173427_Gallery.jpg,
  '1TzRfXiCWwdeejPjmYQ1k677QI-XEU0MI', // Snapchat-1932015769.jpg,
  '1Uswo5jq2fVqiL8fOJ9Ki-84WdTVzEr2A', // Snapchat-2098953106.jpg,
  '1hMswTCWq1dJ3I4dtj20cn8hLBhNiA-Dt' // Snapchat-624431347.jpg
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
