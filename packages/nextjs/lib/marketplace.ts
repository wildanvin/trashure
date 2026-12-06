import { createClient } from "@supabase/supabase-js";

export const photoBucket = "listing-photos";
export const maxPhotoSize = 3 * 1024 * 1024;
export const maxListingPhotos = 4;
export const maxGallerySize = 4 * 1024 * 1024;
export const maxListingDimensionsLength = 80;
export const listingIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function listingPhotoKey(id: string, number: number) {
  return `${id}${number === 1 ? "" : `-${number}`}.webp`;
}

export function listingPhotoUrl(id: string, number = 1) {
  return `/api/marketplace/photos/${id}${number === 1 ? "" : `?view=${number}`}`;
}
export const conditions = {
  like_new: "Like new",
  good: "Good",
  fair: "Fair",
  for_parts: "For parts",
} as const;

export const publicListingFields =
  "id,title,description,dimensions,dimensions_estimated,condition,asking_price_tinybar,pickup_area,lore,photo_path,extra_photo_count";

export type PublicListing = {
  id: string;
  title: string;
  description: string;
  dimensions: string | null;
  dimensions_estimated: boolean;
  condition: keyof typeof conditions;
  asking_price_tinybar: number;
  pickup_area: string;
  lore: string | null;
  photo_path: string | null;
  extra_photo_count: number;
};

export function marketplaceClient(token?: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Marketplace configuration is missing");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
  });
}

export function parseHbar(input: string) {
  if (!/^\d{1,16}(\.\d{1,8})?$/.test(input)) return null;
  const [whole, fraction = ""] = input.split(".");
  const amount = BigInt(whole) * 100_000_000n + BigInt(fraction.padEnd(8, "0"));
  return amount <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(amount) : null;
}

export function formatHbar(tinybar: number | bigint) {
  const amount = BigInt(tinybar);
  if (amount === 0n) return "Free";
  const whole = amount / 100_000_000n;
  const fraction = (amount % 100_000_000n).toString().padStart(8, "0").replace(/0+$/, "");
  return `${whole}${fraction ? `.${fraction}` : ""} HBAR`;
}
