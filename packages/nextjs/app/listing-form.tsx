"use client";

import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import styles from "./marketplace.module.css";
import { WalletConnection } from "./wallet-connection";
import { CameraIcon, CheckCircleIcon, PhotoIcon } from "@heroicons/react/24/outline";
import { useWalletLink } from "~~/lib/funding/use-wallet-link";
import { conditions, maxPhotoSize, parseHbar } from "~~/lib/marketplace";
import { existingMarketplaceSession, marketplaceBrowserClient, marketplaceSession } from "~~/lib/marketplace-session";

async function preparePhoto(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const ratio = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Could not prepare photo");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const photo = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", 0.88));
    if (!photo || photo.size > maxPhotoSize) throw new Error("Photo exceeds the upload limit");
    return photo;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function ListingForm({ walletEnabled }: { walletEnabled: boolean }) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const attempt = useRef<string | null>(null);
  const busy = useRef(false);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string }>();
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [error, setError] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [published, setPublished] = useState<{ id: string; title: string }>();
  const [priceInput, setPriceInput] = useState("");
  const [payout, setPayout] = useState<string>();
  const [verifyingPayout, setVerifyingPayout] = useState(false);
  const { connected, linkWallet } = useWalletLink(walletEnabled);
  const paid = (parseHbar(priceInput.trim()) ?? 0) > 0;

  useEffect(() => {
    if (!paid || !walletEnabled) return;
    let active = true;
    async function readPayout() {
      if (!(await existingMarketplaceSession())) return;
      const { data } = await marketplaceBrowserClient().rpc("funding_context");
      if (active && data?.wallet) setPayout(data.wallet);
    }
    void readPayout().catch(() => undefined);
    return () => {
      active = false;
    };
  }, [paid, walletEnabled]);

  async function verifyPayoutWallet() {
    setVerifyingPayout(true);
    setError("");
    try {
      setPayout(await linkWallet());
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not verify the payout wallet.");
    } finally {
      setVerifyingPayout(false);
    }
  }

  useEffect(() => {
    const preview = photo?.url;
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [photo]);

  async function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    setPreparingPhoto(true);
    setPhotoError("");
    try {
      const blob = await preparePhoto(file);
      setPhoto({ blob, url: URL.createObjectURL(blob) });
      attempt.current = null;
    } catch {
      setPhotoError("That photo could not be read. Try another one from your camera or gallery.");
    } finally {
      setPreparingPhoto(false);
    }
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || preparingPhoto) return;
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title") ?? "").trim();
    const price = parseHbar(String(form.get("price") ?? "").trim());
    const minimum = String(form.get("minimum") ?? "").trim();
    const minimumPrice = minimum ? parseHbar(minimum) : null;
    if (price === null || (minimum && (minimumPrice === null || minimumPrice > price))) {
      setError("Enter a valid HBAR price. Any private minimum must be at or below it.");
      return;
    }
    if (price > 0 && !payout) {
      setError("Verify a payout wallet to publish a paid listing.");
      return;
    }
    if (!title || !String(form.get("description") ?? "").trim() || !String(form.get("pickup_area") ?? "").trim()) {
      setError("Enter a title, description and pickup area.");
      return;
    }

    busy.current = true;
    setPublishing(true);
    setError("");
    attempt.current ??= crypto.randomUUID();
    form.set("id", attempt.current);
    if (photo) form.set("photo", photo.blob, "photo.jpg");

    try {
      const session = await marketplaceSession();
      const response = await fetch("/api/marketplace/listings", {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}` },
        body: form,
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.id)
        throw new Error(result?.error ?? "Your listing could not be published. Try again.");
      setPublished({ id: result.id, title });
      setPhoto(undefined);
      setPriceInput("");
      attempt.current = null;
    } catch (error) {
      setError(error instanceof Error ? error.message : "Publishing did not complete. Try again.");
    } finally {
      busy.current = false;
      setPublishing(false);
    }
  }

  if (published) {
    return (
      <section className={styles.confirmation} role="status">
        <CheckCircleIcon aria-hidden="true" />
        <h2>Listing published</h2>
        <p>{published.title}</p>
        <div className={styles.actions}>
          <Link href={`/get?listing=${published.id}`} className={styles.primary}>
            View listing
          </Link>
          <button className={styles.secondary} type="button" onClick={() => setPublished(undefined)}>
            List another item
          </button>
        </div>
      </section>
    );
  }

  return (
    <form
      onSubmit={publish}
      onChange={() => {
        if (!busy.current) attempt.current = null;
      }}
      aria-busy={publishing}
    >
      <fieldset disabled={publishing} className={styles.compose}>
        <section className={styles.photoSection} aria-label="Listing photo">
          <div className={styles.photoWell}>
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element -- The selected photo is a local blob URL.
              <img src={photo.url} alt="Preview of the selected listing photo" />
            ) : (
              <div className={styles.photoPlaceholder}>
                <span className={styles.cameraMark}>
                  <CameraIcon aria-hidden="true" />
                </span>
                <h2>Add a photo</h2>
                <p>Show the item as it is, including any wear.</p>
              </div>
            )}
          </div>
          <input hidden type="file" accept="image/*" capture="environment" ref={camera} onChange={choosePhoto} />
          <input hidden type="file" accept="image/*" ref={gallery} onChange={choosePhoto} />
          <div className={styles.actions}>
            <button
              className={styles.secondary}
              type="button"
              disabled={preparingPhoto}
              onClick={() => camera.current?.click()}
            >
              <CameraIcon aria-hidden="true" /> {photo ? "Retake" : "Take photo"}
            </button>
            <button
              className={styles.secondary}
              type="button"
              disabled={preparingPhoto}
              onClick={() => gallery.current?.click()}
            >
              <PhotoIcon aria-hidden="true" /> Choose from gallery
            </button>
            {photo && (
              <button
                className={styles.textButton}
                type="button"
                onClick={() => {
                  setPhoto(undefined);
                  setPhotoError("");
                  attempt.current = null;
                }}
              >
                Remove photo
              </button>
            )}
          </div>
          {preparingPhoto && <p role="status">Preparing photo…</p>}
          {photoError && (
            <p className={styles.error} role="alert">
              {photoError}
            </p>
          )}
        </section>

        <section className={styles.formFields} aria-label="Listing details">
          <label className={styles.field}>
            Title
            <input name="title" placeholder="Oak side table" maxLength={80} required />
          </label>
          <label className={styles.field}>
            Description
            <textarea
              name="description"
              rows={3}
              placeholder="A few scratches on top, still sturdy."
              maxLength={1200}
              required
            />
          </label>
          <div className={styles.fieldRow}>
            <label className={styles.field}>
              Condition
              <select name="condition" defaultValue="good">
                {Object.entries(conditions).map(([value, label]) => (
                  <option value={value} key={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              Price in HBAR
              <input
                name="price"
                inputMode="decimal"
                placeholder="0 for Free"
                maxLength={25}
                required
                value={priceInput}
                onChange={event => setPriceInput(event.target.value)}
              />
            </label>
          </div>
          <label className={styles.field}>
            Pickup area
            <input name="pickup_area" placeholder="Neighborhood or district" maxLength={100} required />
          </label>
          {paid && (
            <section className={styles.checkoutStep} aria-label="Payout wallet">
              <h2 className={styles.field}>Payout wallet</h2>
              {payout ? (
                <p role="status">
                  Verified {payout.slice(0, 6)}…{payout.slice(-4)}. This wallet needs Testnet HBAR for claim fees.
                </p>
              ) : walletEnabled ? (
                <>
                  <p>Connect and verify your wallet to receive payment. Verification costs no HBAR.</p>
                  <WalletConnection buttonClassName={styles.secondary} />
                  {connected && (
                    <button
                      className={styles.secondary}
                      type="button"
                      disabled={verifyingPayout}
                      onClick={() => void verifyPayoutWallet()}
                    >
                      {verifyingPayout ? "Waiting for wallet…" : "Verify payout wallet"}
                    </button>
                  )}
                </>
              ) : (
                <p>Wallet verification is unavailable on this deployment.</p>
              )}
            </section>
          )}
          <details className={styles.details}>
            <summary>Item story and seller settings</summary>
            <label className={styles.field}>
              Item story <span>Optional and public</span>
              <textarea name="lore" rows={2} maxLength={600} />
            </label>
            <label className={styles.field}>
              Minimum in HBAR <span>Private</span>
              <input name="minimum" inputMode="decimal" maxLength={25} />
            </label>
            <label className={styles.field}>
              Selling instructions <span>Private</span>
              <textarea name="instructions" rows={2} maxLength={600} />
            </label>
          </details>
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
          <button className={styles.primary} type="submit" disabled={preparingPhoto || publishing || (paid && !payout)}>
            {publishing ? "Publishing…" : "Publish listing"}
          </button>
        </section>
      </fieldset>
    </form>
  );
}
