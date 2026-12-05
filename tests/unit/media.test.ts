// @vitest-environment node
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  isSupportedContentType,
  MEDIA_CONTENT_TYPES,
  mediaTypeFor,
  sniffContentType,
  SUPPORTED_MEDIA_CONTENT_TYPES,
} from "@/lib/media/content-types";
import { resumableUploadEndpoint } from "@/lib/media/resumable";
import {
  importUrlSchema,
  prepareUploadSchema,
  SINGLE_REQUEST_MAX_BYTES,
} from "@/lib/media/upload";
import { validateMediaForNetwork } from "@/providers/registry";
import {
  downloadPublicFile,
  isBlockedAddress,
} from "@/server/services/media/download";
import { readAtMost } from "@/server/services/media/storage";
import { UserError } from "@/server/user-error";

import {
  BUCKET_NAME_PATTERN,
  storageSetupSql,
} from "../../scripts/storage-setup-sql";

const doc = readFileSync("docs/reference/sprout-api-documentation.txt", "utf8");

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(
    parts.flatMap((p) =>
      typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p,
    ),
  );
const ftyp = (major: string, ...compatible: string[]) => {
  const size = 16 + compatible.length * 4;
  return bytes(
    [0, 0, 0, size],
    "ftyp",
    major,
    [0, 0, 0, 0],
    compatible.join(""),
  );
};

describe("supported content types", () => {
  it("are exactly the doc's supported media types table, in order", () => {
    const start = doc.indexOf("Content Type\tCommon Extension");
    const end = doc.indexOf("** Note:", start);
    const rows = doc
      .slice(start, end)
      .split("\n")
      .slice(1)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => line.split("\t"));
    expect(rows.length).toBe(21);
    expect(Object.entries(MEDIA_CONTENT_TYPES)).toEqual(
      rows.map(([type, ext]) => [type, ext]),
    );
  });

  it("map to the doc's media_type values", () => {
    expect(doc).toContain("Supported values are PHOTO, VIDEO, and DOCUMENT");
    expect(mediaTypeFor("image/png")).toBe("PHOTO");
    expect(mediaTypeFor("image/heic-sequence")).toBe("PHOTO");
    expect(mediaTypeFor("video/mp4")).toBe("VIDEO");
    expect(mediaTypeFor("application/x-matroska")).toBe("VIDEO");
    expect(mediaTypeFor("application/pdf")).toBe("DOCUMENT");
    expect(mediaTypeFor("application/x-subrip")).toBe("DOCUMENT");
  });

  it("rejects anything else", () => {
    expect(isSupportedContentType("image/svg+xml")).toBe(false);
    expect(isSupportedContentType("text/plain")).toBe(false);
    expect(isSupportedContentType("toString")).toBe(false);
    expect(SUPPORTED_MEDIA_CONTENT_TYPES).toHaveLength(21);
  });

  it("doc: 50 MiB single uploads, 5 MiB parts", () => {
    expect(doc).toContain("Media files are limited to 50MiB in size");
    expect(SINGLE_REQUEST_MAX_BYTES).toBe(50 * 1024 * 1024);
  });
});

describe("sniffContentType (by bytes, not name)", () => {
  const cases: [string, Uint8Array, string | null][] = [
    [
      "png",
      bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]),
      "image/png",
    ],
    ["gif87", bytes("GIF87a", [1, 0]), "image/gif"],
    ["gif89", bytes("GIF89a", [1, 0]), "image/gif"],
    ["jpeg", bytes([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]), "image/jpeg"],
    ["webp", bytes("RIFF", [0, 0, 0, 0], "WEBPVP8 "), "image/webp"],
    ["avi", bytes("RIFF", [0, 0, 0, 0], "AVI LIST"), "video/x-msvideo"],
    ["other riff", bytes("RIFF", [0, 0, 0, 0], "WAVEfmt "), null],
    ["pdf", bytes("%PDF-1.7\n"), "application/pdf"],
    ["mpeg ps", bytes([0, 0, 1, 0xba, 0x44]), "video/mpeg"],
    ["mpeg video", bytes([0, 0, 1, 0xb3, 0x14]), "video/mpeg"],
    ["mov", ftyp("qt  ", "qt  "), "video/quicktime"],
    ["mp4 isom", ftyp("isom", "isom", "iso2", "mp41"), "video/mp4"],
    ["mp4 mp42", ftyp("mp42", "mp42", "isom"), "video/mp4"],
    ["avif", ftyp("avif", "mif1", "miaf"), "image/avif"],
    ["heic", ftyp("heic", "mif1", "heic"), "image/heic"],
    ["heif", ftyp("mif1", "mif1"), "image/heif"],
    ["heic sequence", ftyp("hevc", "msf1", "hevc"), "image/heic-sequence"],
    ["heif jpeg", ftyp("jpeg", "mif1", "jpeg"), "image/x-heif-jpeg"],
    ["unknown brand", ftyp("zzzz", "yyyy"), null],
    [
      "webm",
      bytes(
        [0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 1, 0x42, 0x82, 0x84],
        "webm",
      ),
      "video/webm",
    ],
    [
      "mkv",
      bytes([0x1a, 0x45, 0xdf, 0xa3, 0xa3, 0x42, 0x82, 0x88], "matroska"),
      "video/x-matroska",
    ],
    ["h264", bytes([0, 0, 0, 1, 0x67, 0x42, 0, 0x1e]), "video/avc"],
    ["h264 aud", bytes([0, 0, 1, 0x09, 0xf0]), "video/avc"],
    ["h265", bytes([0, 0, 0, 1, 0x40, 0x01, 0x0c]), "video/hevc"],
    ["av1 ivf", bytes("DKIF", [0, 0, 0x20, 0], "AV01"), "video/av1"],
    ["av1 obu", bytes([0x12, 0x00, 0x0a, 0x0b]), "video/av1"],
    [
      "srt",
      bytes("1\r\n00:00:01,000 --> 00:00:02,500\r\nHello\r\n"),
      "application/x-subrip",
    ],
    [
      "srt bom",
      bytes([0xef, 0xbb, 0xbf], "1\n00:00:01.000 --> 00:00:02.000\nHi\n"),
      "application/x-subrip",
    ],
    ["plain text", bytes("hello world, this is not a media file"), null],
    ["svg", bytes('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), null],
    ["zip", bytes("PK", [3, 4, 0, 0]), null],
    ["exe", bytes("MZ", [0x90, 0]), null],
    ["empty", new Uint8Array(), null],
  ];
  it.each(cases)("%s", (_name, input, expected) => {
    expect(sniffContentType(input)).toBe(expected);
  });
});

describe("upload schemas and endpoints", () => {
  it("only accept supported content types", () => {
    expect(
      prepareUploadSchema.safeParse({
        filename: "a.png",
        sizeBytes: 10,
        contentType: "image/png",
      }).success,
    ).toBe(true);
    expect(
      prepareUploadSchema.safeParse({
        filename: "a.svg",
        sizeBytes: 10,
        contentType: "image/svg+xml",
      }).success,
    ).toBe(false);
  });

  it("URL import needs http(s)", () => {
    expect(
      importUrlSchema.safeParse({ url: "https://a.example/x.png" }).success,
    ).toBe(true);
    expect(
      importUrlSchema.safeParse({ url: "ftp://a.example/x.png" }).success,
    ).toBe(false);
    expect(
      importUrlSchema.safeParse({ url: "file:///etc/passwd" }).success,
    ).toBe(false);
  });

  it("resumable uploads use the direct storage host for hosted projects", () => {
    expect(resumableUploadEndpoint("https://abcd1234.supabase.co")).toBe(
      "https://abcd1234.storage.supabase.co/storage/v1/upload/resumable",
    );
    expect(resumableUploadEndpoint("http://127.0.0.1:54321")).toBe(
      "http://127.0.0.1:54321/storage/v1/upload/resumable",
    );
  });

  it("storage setup SQL only accepts safe bucket names", () => {
    expect(BUCKET_NAME_PATTERN.test("media-production")).toBe(true);
    expect(() => storageSetupSql("bad'; drop table x; --")).toThrow();
    const sql = storageSetupSql("media-test").join("\n");
    expect(sql).toContain("for select to authenticated");
    expect(sql).toContain("for insert to authenticated");
    expect(sql).toContain("for delete to authenticated");
    expect(sql).not.toContain("for update");
  });
});

describe("per-network media validation hook", () => {
  it("the Demo provider invents no limits", () => {
    expect(
      validateMediaForNetwork("demo", "INSTAGRAM", [
        {
          mediaType: "VIDEO",
          contentType: "video/x-matroska",
          sizeBytes: 10 ** 9,
          filename: "huge.mkv",
        },
      ]),
    ).toEqual([]);
  });
});

describe("blocked addresses", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "fe80::1",
    "fd00::1",
    "::ffff:127.0.0.1",
    "not-an-ip",
  ])("%s is blocked", (address) => {
    expect(isBlockedAddress(address)).toBe(true);
  });
  it.each(["93.184.215.14", "8.8.8.8", "2606:4700::1111", "::ffff:8.8.8.8"])(
    "%s is allowed",
    (address) => {
      expect(isBlockedAddress(address)).toBe(false);
    },
  );
});

describe("downloadPublicFile", () => {
  let server: Server;
  let base: string;
  const png = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

  beforeAll(async () => {
    server = createServer((req, res) => {
      if (req.url === "/photo.png") {
        res.writeHead(200, { "content-type": "image/png" });
        res.end(png);
      } else if (req.url === "/named") {
        res.writeHead(200, {
          "content-disposition": 'attachment; filename="holiday.png"',
        });
        res.end(png);
      } else if (req.url === "/big") {
        res.writeHead(200);
        res.end(new Uint8Array(2000));
      } else if (req.url === "/big-chunked") {
        res.writeHead(200, { "transfer-encoding": "chunked" });
        res.write(new Uint8Array(600));
        res.end(new Uint8Array(600));
      } else if (req.url === "/slow") {
        res.writeHead(200);
        res.write(new Uint8Array(10));
        setTimeout(() => res.end(), 2000);
      } else if (req.url?.startsWith("/redirect")) {
        res.writeHead(302, { location: req.url + "x" });
        res.end();
      } else if (req.url === "/to-photo") {
        res.writeHead(301, { location: "/photo.png" });
        res.end();
      } else {
        res.writeHead(404);
        res.end();
      }
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  const local = {
    maxBytes: 1000,
    timeoutMs: 1000,
    allowPrivateAddresses: true,
  };

  async function refusal(promise: Promise<unknown>) {
    const error = await promise.then(
      () => null,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(UserError);
    return (error as Error).message;
  }

  it("downloads a file and names it from the URL or Content-Disposition", async () => {
    const a = await downloadPublicFile(`${base}/photo.png`, local);
    expect(a.bytes).toEqual(png);
    expect(a.filename).toBe("photo.png");
    const b = await downloadPublicFile(`${base}/named`, local);
    expect(b.filename).toBe("holiday.png");
  });

  it("follows a redirect, but not endlessly", async () => {
    expect((await downloadPublicFile(`${base}/to-photo`, local)).filename).toBe(
      "photo.png",
    );
    expect(
      await refusal(downloadPublicFile(`${base}/redirect`, local)),
    ).toMatch(/redirects too many times/);
  });

  it("enforces the size cap with and without Content-Length", async () => {
    expect(await refusal(downloadPublicFile(`${base}/big`, local))).toMatch(
      /larger than/,
    );
    expect(
      await refusal(downloadPublicFile(`${base}/big-chunked`, local)),
    ).toMatch(/larger than/);
  });

  it("gives up after the time limit", async () => {
    expect(
      await refusal(
        downloadPublicFile(`${base}/slow`, { ...local, timeoutMs: 300 }),
      ),
    ).toMatch(/longer than/);
  });

  it("reports HTTP errors", async () => {
    expect(await refusal(downloadPublicFile(`${base}/missing`, local))).toMatch(
      /HTTP 404/,
    );
  });

  it("refuses private addresses, other schemes and credentials", async () => {
    const options = { maxBytes: 1000, timeoutMs: 1000 };
    expect(
      await refusal(downloadPublicFile(`${base}/photo.png`, options)),
    ).toMatch(/can't be used/);
    expect(
      await refusal(
        downloadPublicFile("http://intranet.example/x.png", {
          ...options,
          lookup: async () => ["10.0.0.5"],
        }),
      ),
    ).toMatch(/can't be used/);
    expect(
      await refusal(
        downloadPublicFile("http://mixed.example/x.png", {
          ...options,
          lookup: async () => ["93.184.215.14", "127.0.0.1"],
        }),
      ),
    ).toMatch(/can't be used/);
    expect(
      await refusal(downloadPublicFile("ftp://example.com/x.png", options)),
    ).toMatch(/http/);
    expect(
      await refusal(
        downloadPublicFile("https://u:p@example.com/x.png", options),
      ),
    ).toMatch(/user name or password/);
  });
});

describe("readAtMost", () => {
  it("stops after the first bytes", async () => {
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        controller.enqueue(new Uint8Array(1000).fill(pulled));
        if (pulled > 100) controller.close();
      },
    });
    const head = await readAtMost(stream, 2500);
    expect(head.length).toBe(2500);
    expect(head[2499]).toBe(3);
    expect(pulled).toBeLessThan(10);
  });
});
