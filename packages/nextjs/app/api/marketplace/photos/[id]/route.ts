import { listingIdPattern, listingPhotoKey, marketplaceClient, photoBucket } from "~~/lib/marketplace";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const view = new URL(request.url).searchParams.get("view") ?? "1";
  if (!listingIdPattern.test(id) || !/^[1-4]$/.test(view)) return new Response(null, { status: 404 });

  try {
    const { data, error } = await marketplaceClient()
      .storage.from(photoBucket)
      .download(listingPhotoKey(id, Number(view)));
    if (error || !data) return new Response(null, { status: 404 });
    return new Response(data, {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "public, max-age=60",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}
