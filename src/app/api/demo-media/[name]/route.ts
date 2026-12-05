import type { NextRequest } from "next/server";

import { demoMediaSvg } from "@/providers/demo/media";

/**
 * Demo message pictures (avatars, photos, video stills). Generated from the
 * file name; they contain no workspace data, so they need no session.
 */
export async function GET(
  _request: NextRequest,
  ctx: RouteContext<"/api/demo-media/[name]">,
) {
  const { name } = await ctx.params;
  const svg = demoMediaSvg(name);
  if (!svg) return new Response("Not found", { status: 404 });
  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
