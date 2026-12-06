import Link from "next/link";
import { AgentIntro } from "../agent-intro";
import { FreePickup } from "../free-pickup";
import { FundingPanelLoader } from "../funding-panel-loader";
import { FundingSurface, fundingUiConfig } from "../funding-surface";
import { MarketplaceShell } from "../marketplace-shell";
import styles from "../marketplace.module.css";
import { PickupInbox } from "../pickup-inbox";
import { GoalDiscovery } from "./goal-discovery";
import { ListingDimensions } from "./listing-dimensions";
import { ListingGallery } from "./listing-gallery";
import { MagnifyingGlassIcon, MapPinIcon, PhotoIcon } from "@heroicons/react/24/outline";
import {
  type PublicListing,
  conditions,
  formatHbar,
  listingIdPattern,
  marketplaceClient,
  parseHbar,
  publicListingFields,
} from "~~/lib/marketplace";

export const dynamic = "force-dynamic";
export const metadata = { title: "Get | Trashure" };

type CatalogFilters = {
  query: string;
  area: string;
  maximum: number | null;
  condition: string;
  free: boolean;
  sort: string;
};

async function readListings(filters: CatalogFilters, listing: string): Promise<PublicListing[] | null> {
  try {
    let request = marketplaceClient().from("listings").select(publicListingFields).eq("status", "published").limit(24);
    if (listing) request = request.eq("id", listing);
    else {
      if (filters.query)
        request = request.textSearch("search_document", filters.query, { config: "simple", type: "plain" });
      if (filters.area) request = request.ilike("pickup_area", `%${filters.area.replace(/[\\%_*]/g, "\\$&")}%`);
      if (filters.condition) request = request.eq("condition", filters.condition);
      if (filters.free) request = request.eq("asking_price_tinybar", 0);
      else if (filters.maximum !== null) request = request.lte("asking_price_tinybar", filters.maximum);
      if (filters.sort !== "recent")
        request = request.order("asking_price_tinybar", { ascending: filters.sort === "low" });
      request = request.order("published_at", { ascending: false });
    }
    const { data, error } = await request;
    return error ? null : data;
  } catch {
    return null;
  }
}

export default async function Get({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string | string[];
    listing?: string | string[];
    need?: string | string[];
    pack?: string | string[];
    photo?: string | string[];
    area?: string | string[];
    max?: string | string[];
    condition?: string | string[];
    free?: string | string[];
    sort?: string | string[];
  }>;
}) {
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const area = typeof params.area === "string" ? params.area.trim().slice(0, 100) : "";
  const maxText = typeof params.max === "string" ? params.max.trim().slice(0, 25) : "";
  const maximum = maxText ? parseHbar(maxText) : null;
  const condition =
    typeof params.condition === "string" && Object.hasOwn(conditions, params.condition) ? params.condition : "";
  const free = params.free === "1";
  const sort = params.sort === "low" || params.sort === "high" ? params.sort : "recent";
  const filtering = Boolean(area || maxText || condition || free || sort !== "recent");
  const invalidPrice = !free && Boolean(maxText && maximum === null);
  const missing = typeof params.need === "string" ? params.need.trim().slice(0, 240) : undefined;
  const listing = typeof params.listing === "string" && listingIdPattern.test(params.listing) ? params.listing : "";
  const pack = typeof params.pack === "string" && listingIdPattern.test(params.pack) ? params.pack : undefined;
  const photoView = typeof params.photo === "string" && /^[1-4]$/.test(params.photo) ? Number(params.photo) : 1;
  if (pack && !listing) {
    return (
      <MarketplaceShell active="get">
        <Link href="/get" className={styles.backLink}>
          ← Back to planning
        </Link>
        <FundingSurface side="buy" focusPack={pack} />
        <PickupInbox side="buy" pack={pack} />
      </MarketplaceShell>
    );
  }
  const listings =
    invalidPrice && !listing ? [] : await readListings({ query, area, maximum, condition, free, sort }, listing);
  const funding = fundingUiConfig();

  return (
    <MarketplaceShell active="get">
      {listing ? (
        <Link href="/get" className={styles.backLink}>
          ← Browse listings
        </Link>
      ) : (
        <>
          <PickupInbox side="buy" />
          <section className={styles.studio} aria-label="Plan with Getty">
            <AgentIntro agent="getty" />
            <GoalDiscovery canFund={Boolean(funding?.walletEnabled)} />
          </section>
          <FundingSurface side="buy" missing={missing} />
        </>
      )}

      <section id="local-finds" className={styles.catalog} aria-label={listing ? "Listing" : "Local finds"}>
        {!listing && (
          <div className={styles.sectionHeading}>
            <h2>{query || filtering ? "Search results" : "Local finds"}</h2>
            <form action="/get#local-finds" role="search" className={styles.catalogSearch}>
              <div className={styles.search}>
                <label className={styles.searchInput}>
                  <MagnifyingGlassIcon aria-hidden="true" />
                  <span className="sr-only">Search listings</span>
                  <input
                    type="search"
                    name="q"
                    placeholder="Search objects or neighborhoods…"
                    defaultValue={query}
                    maxLength={100}
                  />
                </label>
                <button className={styles.secondary} type="submit">
                  Search
                </button>
              </div>
              <details open={filtering} className={styles.catalogFilters}>
                <summary>Filters{filtering ? " applied" : ""}</summary>
                <div className={styles.catalogFilterFields}>
                  <label className={styles.field}>
                    Pickup area
                    <input name="area" defaultValue={area} maxLength={100} placeholder="City or neighborhood" />
                  </label>
                  <label className={styles.field}>
                    Maximum price in HBAR
                    <input name="max" defaultValue={maxText} inputMode="decimal" maxLength={25} />
                  </label>
                  <label className={styles.field}>
                    Condition
                    <select name="condition" defaultValue={condition}>
                      <option value="">Any condition</option>
                      {Object.entries(conditions).map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={styles.field}>
                    Sort by
                    <select name="sort" defaultValue={sort}>
                      <option value="recent">Newest first</option>
                      <option value="low">Lowest price first</option>
                      <option value="high">Highest price first</option>
                    </select>
                  </label>
                  <label className={styles.assembly}>
                    <input name="free" type="checkbox" value="1" defaultChecked={free} /> Free items only
                  </label>
                </div>
                <div className={styles.actions}>
                  <button className={styles.primary} type="submit">
                    Apply filters
                  </button>
                  {(filtering || query) && (
                    <Link href="/get#local-finds" className={styles.secondary}>
                      Clear search and filters
                    </Link>
                  )}
                </div>
              </details>
            </form>
          </div>
        )}
        {!listing && invalidPrice ? (
          <p role="alert" className={styles.error}>
            Enter a valid maximum price in HBAR.
          </p>
        ) : listings === null ? (
          <p role="alert" className={styles.empty}>
            Listings are temporarily unavailable. Try again.
          </p>
        ) : listings.length ? (
          <ul className={listing ? styles.listingDetail : styles.listings}>
            {listings.map((item, index) => (
              <li key={item.id} className={styles.listing}>
                {listing && item.photo_path && item.extra_photo_count > 0 ? (
                  <ListingGallery
                    id={item.id}
                    title={item.title}
                    count={item.extra_photo_count + 1}
                    requestedView={photoView}
                  />
                ) : (
                  <div className={styles.listingImage}>
                    {item.photo_path ? (
                      // eslint-disable-next-line @next/next/no-img-element -- The upload is already resized and encoded as WebP.
                      <img
                        src={`/api/marketplace/photos/${item.id}`}
                        alt={listing ? item.title : ""}
                        width={640}
                        height={480}
                        loading={listing || index < 2 ? "eager" : "lazy"}
                      />
                    ) : (
                      <PhotoIcon aria-hidden="true" />
                    )}
                  </div>
                )}
                <div className={styles.listingBody}>
                  {listing ? (
                    <h1>{item.title}</h1>
                  ) : (
                    <h3>
                      <Link className={styles.tileLink} href={`/get?listing=${item.id}`}>
                        {item.title}
                      </Link>
                    </h3>
                  )}
                  <p className={styles.price}>{formatHbar(item.asking_price_tinybar)}</p>
                  {listing && <p>{item.description}</p>}
                  {listing && item.dimensions && (
                    <ListingDimensions key={item.id} value={item.dimensions} estimated={item.dimensions_estimated} />
                  )}
                  <p className={styles.pickup}>
                    <MapPinIcon aria-hidden="true" /> {item.pickup_area}{" "}
                    {listing && <span>· {conditions[item.condition]}</span>}
                  </p>
                  {listing && item.lore && (
                    <details className={styles.details}>
                      <summary>Item story</summary>
                      <p>{item.lore}</p>
                    </details>
                  )}
                  {listing && item.asking_price_tinybar === 0 && <FreePickup key={item.id} listingId={item.id} />}
                  {listing && item.asking_price_tinybar > 0 && funding && (
                    <div className={styles.negotiations}>
                      <FundingPanelLoader
                        key={item.id}
                        side="buy"
                        {...funding}
                        purchase={{ listingId: item.id, price: item.asking_price_tinybar }}
                      />
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.empty}>
            {listing
              ? "This listing is unavailable."
              : query || filtering
                ? "No matching items. Try a different search."
                : "No items have been published yet."}
          </p>
        )}
      </section>
    </MarketplaceShell>
  );
}
