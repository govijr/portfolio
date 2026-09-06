const ALLOWED_SOURCES = [
  { host: "wabi.ai", pathPrefix: "/_renderer/assets/" },
  { host: "images.unsplash.com", pathPrefix: "/photo-" },
  {
    host: "lyfsmqyastqqkhvmjpcb.supabase.co",
    pathPrefix: "/storage/v1/object/public/gallery-images/",
  },
] as const;

export async function GET(request: Request) {
  const source = new URL(request.url).searchParams.get("src");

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

  try {
    const response = await fetch(imageURL, {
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
