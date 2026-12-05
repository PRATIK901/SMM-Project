/**
 * Supported media content types and file sniffing. Safe for client and server.
 *
 * The list is the reference doc's "supported media types" table (Simple
 * Media Upload), in its order, with each type's common extension. Anything
 * else is rejected. The type of a file is decided by its bytes
 * (`sniffContentType`), never by its name or the browser's guess.
 */
import type { MediaType } from "@/generated/prisma/enums";

export const MEDIA_CONTENT_TYPES = {
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/heic": "heic",
  "image/avif": "avif",
  "video/x-msvideo": "avi",
  "video/quicktime": "mov",
  "video/mp4": "mp4",
  "video/mpeg": "mpg",
  "image/heic-sequence": "heifs",
  "video/hevc": "hevc",
  "video/avc": "avc",
  "video/av1": "av1",
  "image/x-heif-jpeg": "jpeg",
  "image/heif": "heif",
  "video/webm": "webm",
  "video/x-matroska": "mkv",
  "application/x-matroska": "mkv",
  "application/x-subrip": "srt",
  "application/pdf": "pdf",
} as const;

export type MediaContentType = keyof typeof MEDIA_CONTENT_TYPES;

export const SUPPORTED_MEDIA_CONTENT_TYPES = Object.keys(
  MEDIA_CONTENT_TYPES,
) as MediaContentType[];

export function isSupportedContentType(
  value: string,
): value is MediaContentType {
  return Object.hasOwn(MEDIA_CONTENT_TYPES, value);
}

/**
 * The doc's media_type ("Supported values are PHOTO, VIDEO, and DOCUMENT")
 * for a content type: images are PHOTO, videos (and Matroska) are VIDEO, and
 * the rest (PDF, SubRip subtitles) are DOCUMENT, the only remaining value.
 */
export function mediaTypeFor(contentType: MediaContentType): MediaType {
  if (contentType.startsWith("image/")) return "PHOTO";
  if (contentType.startsWith("video/")) return "VIDEO";
  if (contentType === "application/x-matroska") return "VIDEO";
  return "DOCUMENT";
}

export const MEDIA_TYPE_LABELS: Record<MediaType, string> = {
  PHOTO: "Photo",
  VIDEO: "Video",
  DOCUMENT: "Document",
};

/** File extensions for the file picker's `accept` attribute. */
export const MEDIA_ACCEPT = [
  ...new Set([
    ...Object.values(MEDIA_CONTENT_TYPES).map((ext) => `.${ext}`),
    ".jpeg",
    ".mpeg",
  ]),
].join(",");

/** How many leading bytes `sniffContentType` needs to see. */
export const SNIFF_BYTES = 4096;

/** Images most browsers can draw in an <img>, used for thumbnails. */
export const BROWSER_IMAGE_TYPES: ReadonlySet<MediaContentType> = new Set([
  "image/png",
  "image/gif",
  "image/webp",
  "image/jpeg",
  "image/avif",
]);

// ---------------------------------------------------------------------------
// Sniffing
// ---------------------------------------------------------------------------

function startsWith(bytes: Uint8Array, signature: number[], offset = 0) {
  if (bytes.length < offset + signature.length) return false;
  return signature.every((b, i) => bytes[offset + i] === b);
}

function ascii(bytes: Uint8Array, start: number, length: number): string {
  if (bytes.length < start + length) return "";
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

/**
 * ISO base media file format (MP4, QuickTime, HEIF, AVIF): the `ftyp` box's
 * major brand, then its compatible brands, decide the type.
 * Brands: ISO/IEC 14496-12 / 14496-14 (MP4), QuickTime ("qt  "),
 * ISO/IEC 23008-12 (HEIF: mif1, heic/heix, hevc/hevx, jpeg) and AV1 Image
 * File Format (avif/avis).
 */
const FTYP_BRANDS: Record<string, MediaContentType> = {
  "qt  ": "video/quicktime",
  avif: "image/avif",
  avis: "image/avif",
  heic: "image/heic",
  heix: "image/heic",
  hevc: "image/heic-sequence",
  hevx: "image/heic-sequence",
  jpeg: "image/x-heif-jpeg",
  mif1: "image/heif",
  isom: "video/mp4",
  iso2: "video/mp4",
  iso3: "video/mp4",
  iso4: "video/mp4",
  iso5: "video/mp4",
  iso6: "video/mp4",
  mp41: "video/mp4",
  mp42: "video/mp4",
  avc1: "video/mp4",
  dash: "video/mp4",
  "M4V ": "video/mp4",
};

function sniffFtyp(bytes: Uint8Array): MediaContentType | null {
  if (ascii(bytes, 4, 4) !== "ftyp") return null;
  const boxSize =
    ((bytes[0]! << 24) | (bytes[1]! << 16) | (bytes[2]! << 8) | bytes[3]!) >>>
    0;
  const brands = [ascii(bytes, 8, 4)];
  const end = Math.min(boxSize, bytes.length);
  for (let offset = 16; offset + 4 <= end; offset += 4) {
    brands.push(ascii(bytes, offset, 4));
  }
  for (const brand of brands) {
    const type = FTYP_BRANDS[brand];
    if (type) return type;
  }
  return null;
}

/** EBML (Matroska / WebM): the DocType element (ID 0x4282) names the format. */
function sniffEbml(bytes: Uint8Array): MediaContentType | null {
  if (!startsWith(bytes, [0x1a, 0x45, 0xdf, 0xa3])) return null;
  const limit = Math.min(bytes.length - 3, 64);
  for (let i = 4; i < limit; i++) {
    if (bytes[i] === 0x42 && bytes[i + 1] === 0x82) {
      const sizeByte = bytes[i + 2]!;
      if ((sizeByte & 0x80) === 0) return null; // only 1-byte sizes expected
      const docType = ascii(bytes, i + 3, sizeByte & 0x7f);
      if (docType === "webm") return "video/webm";
      if (docType === "matroska") return "video/x-matroska";
      return null;
    }
  }
  return null;
}

/** H.264 / H.265 Annex B byte streams: a start code, then the first NAL unit. */
function sniffAnnexB(bytes: Uint8Array): MediaContentType | null {
  let offset: number;
  if (startsWith(bytes, [0, 0, 0, 1])) offset = 4;
  else if (startsWith(bytes, [0, 0, 1])) offset = 3;
  else return null;
  const header = bytes[offset];
  if (header === undefined || header & 0x80) return null; // forbidden_zero_bit
  // H.265: 2-byte header, nal_unit_type = bits 1-6; VPS (32) or AUD (35).
  const hevcType = (header >> 1) & 0x3f;
  if ((hevcType === 32 || hevcType === 35) && bytes[offset + 1] === 0x01) {
    return "video/hevc";
  }
  // H.264: nal_unit_type = low 5 bits; SPS (7) or access unit delimiter (9).
  const avcType = header & 0x1f;
  if (avcType === 7 || avcType === 9) return "video/avc";
  return null;
}

/**
 * AV1: an IVF file whose codec FourCC is "AV01", or a low-overhead OBU
 * stream starting with a temporal delimiter OBU (header 0x12, size 0).
 */
function sniffAv1(bytes: Uint8Array): MediaContentType | null {
  if (ascii(bytes, 0, 4) === "DKIF" && ascii(bytes, 8, 4) === "AV01") {
    return "video/av1";
  }
  if (startsWith(bytes, [0x12, 0x00])) return "video/av1";
  return null;
}

const SRT_START =
  /^\s*\d+[ \t]*\r?\n\d{2}:\d{2}:\d{2}[,.]\d{3}[ \t]*-->[ \t]*\d{2}:\d{2}:\d{2}[,.]\d{3}/;

/** SubRip: a cue number, then a "00:00:01,000 --> 00:00:02,000" line. */
function sniffSrt(bytes: Uint8Array): MediaContentType | null {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: false }).decode(
      bytes.subarray(0, 512),
    );
  } catch {
    return null;
  }
  return SRT_START.test(text.replace(/^﻿/, "")) ? "application/x-subrip" : null;
}

/**
 * The supported content type the file's first bytes show, or null if they
 * match none of them. Pass at least the first SNIFF_BYTES bytes.
 */
export function sniffContentType(bytes: Uint8Array): MediaContentType | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return "image/png";
  }
  if (ascii(bytes, 0, 6) === "GIF87a" || ascii(bytes, 0, 6) === "GIF89a") {
    return "image/gif";
  }
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (ascii(bytes, 0, 4) === "RIFF") {
    const form = ascii(bytes, 8, 4);
    if (form === "WEBP") return "image/webp";
    if (form === "AVI ") return "video/x-msvideo";
    return null;
  }
  if (ascii(bytes, 0, 5) === "%PDF-") return "application/pdf";
  // MPEG program stream pack header, or MPEG-1/2 video sequence header.
  if (
    startsWith(bytes, [0, 0, 1, 0xba]) ||
    startsWith(bytes, [0, 0, 1, 0xb3])
  ) {
    return "video/mpeg";
  }
  return (
    sniffFtyp(bytes) ??
    sniffEbml(bytes) ??
    sniffAv1(bytes) ??
    sniffAnnexB(bytes) ??
    sniffSrt(bytes)
  );
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KiB", "MiB", "GiB", "TiB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value >= 10 || Number.isInteger(value) ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}
