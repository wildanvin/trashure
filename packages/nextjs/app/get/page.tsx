import Link from "next/link";
import { MarketplaceShell } from "../marketplace-shell";
import styles from "../marketplace.module.css";
import { NegotiationActivity } from "../negotiation-activity";
import { GoalDiscovery } from "./goal-discovery";
import { MagnifyingGlassIcon, MapPinIcon, PhotoIcon } from "@heroicons/react/24/outline";
import {
  type PublicListing,
  conditions,
  formatHbar,
  listingIdPattern,
  marketplaceClient,
  publicListingFields,
} from "~~/lib/marketplace";

export const dynamic = "force-dynamic";
export const metadata = { title: "Get | Trashure" };

async function readListings(query: string, listing: string): Promise<PublicListing[] | null> {
  try {
    let request = marketplaceClient()
      .from("listings")
      .select(publicListingFields)
      .order("published_at", { ascending: false })
      .limit(24);
    if (listing) request = request.eq("id", listing);
    else if (query) request = request.textSearch("search_document", query, { config: "simple", type: "plain" });
    const { data, error } = await request;
    return error ? null : data;
  } catch {
    return null;
  }
}

export default async function Get({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; listing?: string | string[] }>;
}) {
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const listing = typeof params.listing === "string" && listingIdPattern.test(params.listing) ? params.listing : "";
  const listings = await readListings(query, listing);

  return (
    <MarketplaceShell active="get">
      <div className={styles.intro}>
        <h1>What do you want to get?</h1>
        <p>{listing ? "Available for local pickup." : "Describe your goal or browse items for local pickup."}</p>
      </div>
      {!listing && <GoalDiscovery />}
      <form action="/get" role="search" className={styles.search}>
        <label className={styles.searchInput}>
          <MagnifyingGlassIcon aria-hidden="true" />
          <span className="sr-only">Search listings</span>
          <input
            type="search"
            name="q"
            placeholder="Try table, wood or your neighborhood"
            defaultValue={query}
            maxLength={100}
          />
        </label>
        <button className={styles.primary} type="submit">
          Search
        </button>
      </form>

      {listings === null ? (
        <p role="alert" className={styles.empty}>
          Listings are temporarily unavailable. Try again.
        </p>
      ) : listings.length ? (
        <section aria-label={query ? "Search results" : "Available items"} className={styles.results}>
          <h2>{query ? "Search results" : listing ? "Listing" : "Available items"}</h2>
          <ul className={styles.listings}>
            {listings.map(item => (
              <li key={item.id} className={styles.listing}>
                <div className={styles.listingImage}>
                  {item.photo_path ? (
                    // eslint-disable-next-line @next/next/no-img-element -- The upload is already resized and encoded as WebP.
                    <img src={`/api/marketplace/photos/${item.id}`} alt={item.title} loading="lazy" />
                  ) : (
                    <PhotoIcon aria-hidden="true" />
                  )}
                </div>
                <div className={styles.listingBody}>
                  <h3>{item.title}</h3>
                  <p className={styles.price}>{formatHbar(item.asking_price_tinybar)}</p>
                  <p>{item.description}</p>
                  <p className={styles.pickup}>
                    <MapPinIcon aria-hidden="true" /> {item.pickup_area} <span>· {conditions[item.condition]}</span>
                  </p>
                  {item.lore && (
                    <details className={styles.details}>
                      <summary>Item story</summary>
                      <p>{item.lore}</p>
                    </details>
                  )}
                  {listing ? (
                    <NegotiationActivity key={item.id} listingId={item.id} asking={item.asking_price_tinybar} />
                  ) : (
                    <Link href={`/get?listing=${item.id}`} className={styles.listingLink}>
                      View listing
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className={styles.empty}>
          {listing
            ? "This listing is unavailable."
            : query
              ? "No matching items. Try a different search."
              : "No items have been published yet."}
        </p>
      )}
    </MarketplaceShell>
  );
}
