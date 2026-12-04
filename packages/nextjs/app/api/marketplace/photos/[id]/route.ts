import { listingIdPattern, marketplaceClient, photoBucket } from "~~/lib/marketplace";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!listingIdPattern.test(id)) return new Response(null, { status: 404 });

  try {
    const { data, error } = await marketplaceClient().storage.from(photoBucket).download(`${id}.webp`);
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
