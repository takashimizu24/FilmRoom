import { auth } from "@/lib/auth";
import { NextRequest } from "next/server";
import { createWriteStream } from "fs";
import { mkdir, unlink } from "fs/promises";
import { pipeline } from "stream/promises";
import { Readable } from "stream";
import path from "path";
import { Upload } from "@aws-sdk/lib-storage";
import { getR2Client, r2Enabled, R2_BUCKET, r2PublicUrl } from "@/lib/r2";
import { needsMp4Conversion } from "@/lib/transcode";
import { SCHEDULE_ORIGIN, ticketUser } from "@/lib/sunrise";

// Videos from phones and PCs can be hundreds of MB, and the app container has
// limited RAM — never buffer the whole upload in memory. The raw request body is
// streamed straight to storage. Uploaded files live on Cloudflare R2 when it's
// configured (see src/lib/r2.ts); otherwise they fall back to the local disk.
//
// Videos are not transcoded here. Doing it inside this request meant big
// uploads hit the ffmpeg timeout and fell back to storing an unplayable file.
// The file is stored as-is and made web-ready in the background once the post
// is saved (see src/lib/videoFix.ts).
// What the file is, by extension. Some pickers (notably iOS sharing a clip
// straight out of the camera roll) hand over a File with an empty `type`, and
// the browser then sends application/octet-stream. Storing that verbatim means
// the object is later served as octet-stream, and a <video> pointed at it just
// fails — the file is perfectly fine, it simply isn't offered as a video.
const TYPE_BY_EXT: Record<string, string> = {
  mov: "video/quicktime",
  qt: "video/quicktime",
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  heic: "image/heic",
  webp: "image/webp",
};

function resolveContentType(headerType: string, filename: string): string {
  const known = headerType && headerType !== "application/octet-stream" ? headerType : "";
  if (known) return known;
  const ext = (filename.split(".").pop() ?? "").toLowerCase();
  return TYPE_BY_EXT[ext] ?? "application/octet-stream";
}

// Inside the schedule app the page is on the schedule app's address and sends big files straight here,
// so this answers cross-origin for that address only.
const cors = (): Record<string, string> =>
  SCHEDULE_ORIGIN
    ? {
        "Access-Control-Allow-Origin": SCHEDULE_ORIGIN,
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "content-type, x-filename",
        "Access-Control-Max-Age": "600",
        Vary: "Origin",
      }
    : {};

export function OPTIONS() {
  return new Response(null, { status: 204, headers: cors() });
}

export async function POST(request: NextRequest) {
  const res = await handle(request);
  for (const [k, v] of Object.entries(cors())) res.headers.set(k, v);
  return res;
}

async function handle(request: NextRequest): Promise<Response> {
  // a ticket from /api/upload/ticket (sent straight here), or the normal session
  const viaTicket = ticketUser(request.nextUrl.searchParams.get("ticket"));
  if (!viaTicket) {
    const session = await auth();
    if (!session?.user?.id) {
      return Response.json({ error: "Login required" }, { status: 401 });
    }
  }

  if (!request.body) {
    return Response.json({ error: "No file data received" }, { status: 400 });
  }

  const originalName = decodeURIComponent(request.headers.get("x-filename") ?? "");
  const ext = path.extname(originalName);
  const filename = `${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`;
  const contentType = resolveContentType(
    request.headers.get("content-type") || "",
    originalName
  );
  // Tells the client this file may be re-encoded after the post is saved. Every
  // video is checked now, not just QuickTime ones.
  const pendingConversion =
    contentType.startsWith("video/") || needsMp4Conversion(originalName, contentType);

  const bodyStream = Readable.fromWeb(request.body as import("stream/web").ReadableStream);

  if (r2Enabled) {
    try {
      const upload = new Upload({
        client: getR2Client(),
        params: {
          Bucket: R2_BUCKET,
          Key: filename,
          Body: bodyStream,
          ContentType: contentType,
          // Short TTL until the background pass has been through: the object's
          // bytes are replaced in place, and a long TTL here would keep serving
          // the unplayable original from cache afterwards. The converted file
          // sets a long, immutable TTL of its own.
          CacheControl: contentType.startsWith("video/")
            ? "public, max-age=300"
            : "public, max-age=31536000, immutable",
        },
      });
      await upload.done();
      return Response.json({ url: r2PublicUrl(filename), pendingConversion });
    } catch (err) {
      console.error("R2 upload failed:", err);
      return Response.json({ error: "Upload failed on the server" }, { status: 500 });
    }
  }

  // Local-disk fallback (development, or when R2 isn't configured).
  const uploadDir = path.join(process.cwd(), "public", "uploads");
  const uploadPath = path.join(uploadDir, filename);
  try {
    await mkdir(uploadDir, { recursive: true });
    await pipeline(bodyStream, createWriteStream(uploadPath));
    return Response.json({ url: `/film/uploads/${filename}`, pendingConversion }); // under the /film basePath
  } catch (err) {
    console.error("Upload failed:", err);
    await unlink(uploadPath).catch(() => {});
    return Response.json({ error: "Upload failed on the server" }, { status: 500 });
  }
}
