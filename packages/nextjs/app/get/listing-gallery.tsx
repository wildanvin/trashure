import Link from "next/link";
import styles from "../marketplace.module.css";
import { listingPhotoUrl } from "~~/lib/marketplace";

export function ListingGallery({
  id,
  title,
  count,
  requestedView,
}: {
  id: string;
  title: string;
  count: number;
  requestedView: number;
}) {
  const view = requestedView >= 1 && requestedView <= count ? requestedView : 1;
  return (
    <div className={styles.listingGallery}>
      <div className={styles.listingImage}>
        {/* eslint-disable-next-line @next/next/no-img-element -- Listing uploads are already encoded as WebP. */}
        <img src={listingPhotoUrl(id, view)} alt={`${title}, photo ${view} of ${count}`} width={640} height={480} />
      </div>
      <div className={styles.photoThumbnails} role="group" aria-label="Listing photos">
        {Array.from({ length: count }, (_, index) => index + 1).map(number => (
          <Link
            key={number}
            href={`/get?listing=${id}${number === 1 ? "" : `&photo=${number}`}`}
            scroll={false}
            className={styles.photoThumbnail}
            aria-label={`Show photo ${number}`}
            aria-current={view === number ? "true" : undefined}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- Listing uploads are already encoded as WebP. */}
            <img src={listingPhotoUrl(id, number)} alt="" width={54} height={54} loading="lazy" />
          </Link>
        ))}
      </div>
    </div>
  );
}
