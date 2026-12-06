import sharp from "sharp";
import {
  conditions,
  listingIdPattern,
  listingPhotoKey,
  marketplaceClient,
  maxGallerySize,
  maxListingDimensionsLength,
  maxListingPhotos,
  maxPhotoSize,
  parseHbar,
  photoBucket,
} from "~~/lib/marketplace";

export const runtime = "nodejs";

function failure(error: string, status: number) {
  return Response.json({ error }, { status });
}

export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer ([\w.-]+)$/)?.[1];
  if (!token) return failure("Your session expired. Try publishing again.", 401);
  if (Number(request.headers.get("content-length")) > maxGallerySize + 16_384) {
    return failure("Choose smaller photos and try again.", 413);
  }

  try {
    const supabase = marketplaceClient(token);
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(token);
    if (authError || !user) return failure("Your session expired. Try publishing again.", 401);

    const form = await request.formData().catch(() => null);
    if (!form) return failure("Check your listing and try again.", 400);
    const field = (name: string) => {
      const value = form.get(name);
      return typeof value === "string" ? value.trim() : "";
    };
    const id = field("id");
    const title = field("title");
    const description = field("description");
    const dimensions = field("dimensions");
    const dimensionsEstimated = Boolean(dimensions && field("dimensions_estimated") === "1");
    const condition = field("condition");
    const pickupArea = field("pickup_area");
    const lore = field("lore");
    const instructions = field("instructions");
    const price = parseHbar(field("price"));
    const minimumText = field("minimum");
    const minimum = minimumText ? parseHbar(minimumText) : null;
    const photos = form.getAll("photo");

    if (
      !listingIdPattern.test(id) ||
      !title ||
      title.length > 80 ||
      !description ||
      description.length > 1200 ||
      !Object.hasOwn(conditions, condition) ||
      !pickupArea ||
      pickupArea.length > 100 ||
      lore.length > 600 ||
      instructions.length > 600 ||
      price === null
    )
      return failure("Check the item details, pickup area and HBAR price.", 400);
    if (dimensions.length > maxListingDimensionsLength) return failure("Keep dimensions under 80 characters.", 400);
    if (minimumText && (minimum === null || minimum > price)) {
      return failure("The private minimum must be at or below the asking price.", 400);
    }

    const previousPublication = async () => {
      const { data } = await supabase
        .from("listing_seller_details")
        .select("listing_id")
        .eq("listing_id", id)
        .maybeSingle();
      return data !== null;
    };
    if (await previousPublication()) return Response.json({ id });

    if (price > 0) {
      const { data, error } = await supabase.rpc("funding_context");
      if (error) return failure("Payout verification is temporarily unavailable.", 503);
      if (!data?.wallet) return failure("Verify a payout wallet to publish a paid listing.", 409);
    }

    if (
      photos.length > maxListingPhotos ||
      !photos.every((photo): photo is File => photo instanceof File && photo.size > 0 && photo.size <= maxPhotoSize)
    ) {
      return failure("Choose up to four photos under 3 MB each.", 413);
    }
    if (photos.reduce((bytes, photo) => bytes + photo.size, 0) > maxGallerySize)
      return failure("Choose smaller photos and try again.", 413);

    const images: Buffer[] = [];
    for (const photo of photos) {
      try {
        const input = sharp(await photo.arrayBuffer(), { limitInputPixels: 16_000_000 });
        const { format, pages } = await input.metadata();
        if (!format || !["jpeg", "png", "webp"].includes(format) || (pages ?? 1) > 1) {
          return failure("Choose a JPEG, PNG or WebP photo.", 400);
        }
        const image = await input
          .rotate()
          .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
          .webp({ quality: 82 })
          .toBuffer();
        images.push(image);
      } catch {
        return failure("That photo could not be read. Choose another one.", 400);
      }
    }
    for (const [index, image] of images.entries()) {
      const { error } = await supabase.storage.from(photoBucket).upload(listingPhotoKey(id, index + 1), image, {
        contentType: "image/webp",
        upsert: true,
      });
      if (error) {
        if (await previousPublication()) return Response.json({ id });
        return failure("A photo could not be uploaded. Try publishing again.", 503);
      }
    }

    const { error } = await supabase.rpc("publish_listing_with_dimensions", {
      listing_id: id,
      listing_title: title,
      listing_description: description,
      listing_condition: condition,
      listing_pickup_area: pickupArea,
      listing_price: price,
      listing_lore: lore || null,
      listing_photo_count: photos.length,
      seller_minimum: minimum,
      seller_instructions: instructions || null,
      listing_dimensions: dimensions || null,
      listing_dimensions_estimated: dimensionsEstimated,
    });
    if (error?.code === "PT409") return failure(error.message, 409);
    if (error) return failure("The listing could not be published. Try again.", 503);
    return Response.json({ id }, { status: 201 });
  } catch {
    return failure("Publishing is temporarily unavailable. Try again.", 503);
  }
}
