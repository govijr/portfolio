const ALLOWED_SOURCES = [
  { host: "wabi.ai", pathPrefix: "/_renderer/assets/" },
  { host: "images.unsplash.com", pathPrefix: "/photo-" },
  {
    host: "lyfsmqyastqqkhvmjpcb.supabase.co",
    pathPrefix: "/storage/v1/object/public/gallery-images/",
  },
] as const;

const SUPABASE_OBJECT_PREFIX = "/storage/v1/object/public/";
const SUPABASE_RENDER_PREFIX = "/storage/v1/render/image/public/";

function boundedInteger(
  value: string | null,
  fallback: number,
  minimum: number,
  maximum: number,
) {
  const parsed = Number.parseInt(value ?? "", 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(parsed, minimum), maximum);
}

function optimizedSource(imageURL: URL, width: number, quality: number) {
  if (
    imageURL.hostname !== "lyfsmqyastqqkhvmjpcb.supabase.co" ||
    !imageURL.pathname.startsWith(SUPABASE_OBJECT_PREFIX)
  ) {
    return imageURL;
  }

  const renderURL = new URL(imageURL.toString());
  renderURL.pathname = imageURL.pathname.replace(
    SUPABASE_OBJECT_PREFIX,
    SUPABASE_RENDER_PREFIX,
  );
  renderURL.search = "";
  renderURL.searchParams.set("width", String(width));
  renderURL.searchParams.set("height", String(width));
  renderURL.searchParams.set("resize", "cover");
  renderURL.searchParams.set("quality", String(quality));
  renderURL.searchParams.set("format", "webp");
  return renderURL;
}

export async function GET(request: Request) {
  const requestURL = new URL(request.url);
  const source = requestURL.searchParams.get("src");

  if (!source) {
    return new Response("Missing image source.", { status: 400 });
  }

  let imageURL: URL;

  try {
    imageURL = new URL(source);
  } catch {
    return new Response("Invalid image source.", { status: 400 });
  }

  const allowedSource = ALLOWED_SOURCES.some(
    ({ host, pathPrefix }) =>
      imageURL.hostname === host && imageURL.pathname.startsWith(pathPrefix),
  );

  if (imageURL.protocol !== "https:" || !allowedSource) {
    return new Response("Image source is not allowed.", { status: 403 });
  }

  const width = boundedInteger(requestURL.searchParams.get("width"), 320, 96, 1024);
  const quality = boundedInteger(requestURL.searchParams.get("quality"), 78, 45, 90);
  const fetchURL = optimizedSource(imageURL, width, quality);

  try {
    const response = await fetch(fetchURL, {
      headers: {
        Accept: "image/avif,image/webp,image/*",
      },
      next: {
        revalidate: 86400,
      },
      redirect: "error",
    });

    if (!response.ok) {
      return new Response("Unable to load orb image.", { status: 502 });
    }

    return new Response(await response.arrayBuffer(), {
      headers: {
        "Cache-Control": "public, max-age=86400, immutable",
        "Content-Type": response.headers.get("content-type") ?? "image/webp",
      },
    });
  } catch {
    return new Response("Unable to load orb image.", { status: 502 });
  }
}
