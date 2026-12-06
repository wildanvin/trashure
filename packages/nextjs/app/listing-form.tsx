"use client";

import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from "react";
import NextImage from "next/image";
import Link from "next/link";
import styles from "./marketplace.module.css";
import { WalletConnection } from "./wallet-connection";
import { CameraIcon, CheckCircleIcon, PhotoIcon, SparklesIcon } from "@heroicons/react/24/outline";
import { useWalletLink } from "~~/lib/funding/use-wallet-link";
import { type DimensionUnit, formatListingDimensions, parseListingDimensions } from "~~/lib/listing-dimensions";
import {
  conditions,
  formatHbar,
  maxGallerySize,
  maxListingDimensionsLength,
  maxListingPhotos,
  parseHbar,
} from "~~/lib/marketplace";
import { existingMarketplaceSession, marketplaceBrowserClient, marketplaceSession } from "~~/lib/marketplace-session";
import type { SellyQuestion } from "~~/lib/selly-draft";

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
    for (const quality of [0.88, 0.72, 0.55]) {
      const photo = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
      if (photo && photo.size <= maxGallerySize / maxListingPhotos) return photo;
    }
    throw new Error("Photo exceeds the upload limit");
  } finally {
    URL.revokeObjectURL(url);
  }
}

const steps = ["Photos", "Item details", "Review"] as const;
type SelectedPhoto = { blob: Blob; url: string };
const blankDimensions = {
  value: "",
  unit: "cm" as DimensionUnit,
  sourceUnit: "cm" as DimensionUnit,
  estimated: false,
  edited: false,
};

function descriptionPrompt(title: string) {
  if (/\b(lamp|light|speaker|radio|fan|phone|charger|monitor)\b/i.test(title))
    return "Does it work? Mention the bulb, cable or accessories it comes with.";
  if (/\b(sofa|rug|curtain|cushion|blanket|jacket|shirt)\b/i.test(title))
    return "Mention the material and any stains or tears.";
  if (/\b(table|desk|chair|door|shelf|shelves|crate|dresser|bench|cabinet|stool|rack)\b/i.test(title))
    return "Mention any wobble, scratches or missing parts.";
  return "Tell buyers what’s included and mention any wear the photo may not show.";
}

export function ListingForm({ walletEnabled }: { walletEnabled: boolean }) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const attempt = useRef<string | null>(null);
  const busy = useRef(false);
  const [photos, setPhotos] = useState<SelectedPhoto[]>([]);
  const [previewUrl, setPreviewUrl] = useState<string>();
  const photoUrls = useRef(new Set<string>());
  const photo = photos[0];
  const preview = photos.find(item => item.url === previewUrl) ?? photo;
  const galleryFull = photos.length >= maxListingPhotos;
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [error, setError] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [published, setPublished] = useState<{ id: string; title: string }>();
  const [step, setStep] = useState(0);
  const [itemTitle, setItemTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dimensions, setDimensions] = useState(blankDimensions);
  const [sellyQuestions, setSellyQuestions] = useState<SellyQuestion[]>([]);
  const [sellyAnswers, setSellyAnswers] = useState<Record<number, string>>({});
  const measurement = parseListingDimensions(dimensions.value, dimensions.sourceUnit);
  const displayedDimensions =
    measurement && dimensions.unit !== dimensions.sourceUnit
      ? formatListingDimensions(measurement, dimensions.unit, false)
      : dimensions.value;
  const publishedDimensions = measurement
    ? formatListingDimensions(measurement, dimensions.unit)
    : dimensions.value.trim();
  const answerDetails = sellyQuestions
    .map((question, index) => question.options.find(option => option.label === sellyAnswers[index])?.detail)
    .filter(Boolean);
  const [draftError, setDraftError] = useState("");
  const [drafting, setDrafting] = useState(false);
  const draftRequest = useRef<AbortController | null>(null);
  const suggested = useRef<{ title: string; description: string } | null>(null);
  const [review, setReview] = useState<{
    title: string;
    price: number;
    pickup: string;
    description: string;
    dimensions: string;
    dimensionsEstimated: boolean;
  }>();
  const [priceInput, setPriceInput] = useState("");
  const [payout, setPayout] = useState<string>();
  const [verifyingPayout, setVerifyingPayout] = useState(false);
  const { connected, linkWallet } = useWalletLink(walletEnabled);
  const paid = (parseHbar(priceInput.trim()) ?? 0) > 0;
  const stepTitle = useRef<HTMLHeadingElement>(null);
  const interacted = useRef(false);

  useEffect(() => {
    if (!interacted.current || !stepTitle.current) return;
    stepTitle.current.focus({ preventScroll: true });
    stepTitle.current.scrollIntoView({ block: "nearest" });
  }, [step]);

  function goToStep(next: number) {
    interacted.current = true;
    setError("");
    setStep(next);
  }

  function stopDraft() {
    draftRequest.current?.abort();
    draftRequest.current = null;
    setDrafting(false);
    setDraftError("");
  }

  useEffect(() => () => draftRequest.current?.abort(), []);

  async function askSelly() {
    if (!photo || draftRequest.current || preparingPhoto) return;
    const controller = new AbortController();
    draftRequest.current = controller;
    setDrafting(true);
    setDraftError("");
    try {
      const session = await marketplaceSession();
      const form = new FormData();
      form.set("photo", photo.blob, "photo.jpg");
      const response = await fetch("/api/marketplace/photo-draft", {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}` },
        body: form,
        signal: controller.signal,
      });
      const draft = await response.json().catch(() => null);
      if (!response.ok || typeof draft?.question !== "string") {
        throw new Error(draft?.error ?? "I couldn’t start a draft. Try again or add the details yourself.");
      }
      if (controller.signal.aborted) return;
      const previousDraft = suggested.current;
      setItemTitle(previous => (previous.trim() && previous !== previousDraft?.title ? previous : draft.title));
      setDescription(previous =>
        previous.trim() && previous !== previousDraft?.description ? previous : draft.description,
      );
      const estimate = typeof draft.dimensions === "string" ? parseListingDimensions(draft.dimensions) : null;
      setDimensions(previous =>
        previous.edited
          ? previous
          : {
              ...blankDimensions,
              unit: previous.unit,
              value: estimate ? formatListingDimensions(estimate, "cm", false) : "",
              estimated: Boolean(estimate),
            },
      );
      suggested.current = draft;
      setSellyQuestions(draft.questions?.length ? draft.questions : [{ prompt: draft.question, options: [] }]);
      setSellyAnswers({});
      goToStep(1);
    } catch (error) {
      if (!controller.signal.aborted) {
        setDraftError(error instanceof Error ? error.message : "I couldn’t start a draft. Try again.");
      }
    } finally {
      if (draftRequest.current === controller) {
        draftRequest.current = null;
        setDrafting(false);
      }
    }
  }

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
    const urls = photoUrls.current;
    return () => {
      urls.forEach(url => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  function removePhoto(url: string) {
    if (photo?.url === url) {
      stopDraft();
      setSellyQuestions([]);
      setSellyAnswers({});
      setDimensions(previous => (previous.edited ? previous : { ...blankDimensions, unit: previous.unit }));
    }
    setPhotos(previous => previous.filter(item => item.url !== url));
    setPreviewUrl(undefined);
    URL.revokeObjectURL(url);
    photoUrls.current.delete(url);
    setPhotoError("");
    attempt.current = null;
  }

  function makeCover(item: SelectedPhoto) {
    stopDraft();
    setSellyQuestions([]);
    setSellyAnswers({});
    setDimensions(previous => (previous.edited ? previous : { ...blankDimensions, unit: previous.unit }));
    setPhotos(previous => [item, ...previous.filter(entry => entry.url !== item.url)]);
    attempt.current = null;
  }

  async function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (!files.length || galleryFull) return;
    stopDraft();
    setPreparingPhoto(true);
    setPhotoError("");
    const available = maxListingPhotos - photos.length;
    const added: SelectedPhoto[] = [];
    let unreadable = false;
    for (const file of files.slice(0, available)) {
      try {
        const blob = await preparePhoto(file);
        const url = URL.createObjectURL(blob);
        photoUrls.current.add(url);
        added.push({ blob, url });
      } catch {
        unreadable = true;
      }
    }
    if (added.length) {
      setPhotos(previous => [...previous, ...added]);
      setPreviewUrl(added[0].url);
      attempt.current = null;
    }
    if (unreadable) setPhotoError("Some photos couldn’t be read. Try another image from your camera or gallery.");
    else if (files.length > available) setPhotoError("Only the first four photos fit in this listing.");
    setPreparingPhoto(false);
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || preparingPhoto) return;
    if (step === 0) {
      stopDraft();
      goToStep(1);
      return;
    }
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title") ?? "").trim();
    const description = [String(form.get("description") ?? "").trim(), ...answerDetails].filter(Boolean).join(" ");
    const pickup = String(form.get("pickup_area") ?? "").trim();
    const price = parseHbar(String(form.get("price") ?? "").trim());
    const minimum = String(form.get("minimum") ?? "").trim();
    const minimumPrice = minimum ? parseHbar(minimum) : null;
    if (price === null || (minimum && (minimumPrice === null || minimumPrice > price))) {
      setError("Enter a valid HBAR price. Any private minimum must be at or below it.");
      return;
    }
    if (!title || !description || !pickup) {
      setError("Enter a title, description and pickup area.");
      return;
    }
    if (description.length > 1200 || publishedDimensions.length > maxListingDimensionsLength) {
      setError("Shorten the description or dimensions before publishing.");
      return;
    }
    if (step === 1) {
      setReview({
        title,
        price,
        pickup,
        description,
        dimensions: publishedDimensions,
        dimensionsEstimated: dimensions.estimated,
      });
      goToStep(2);
      return;
    }
    if (price > 0 && !payout) {
      setError("Verify a payout wallet to publish a paid listing.");
      return;
    }

    busy.current = true;
    setPublishing(true);
    setError("");
    attempt.current ??= crypto.randomUUID();
    form.set("id", attempt.current);
    form.set("description", description);
    form.set("dimensions", publishedDimensions);
    photos.forEach((item, index) => form.append("photo", item.blob, `photo-${index + 1}.jpg`));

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
      photoUrls.current.forEach(url => URL.revokeObjectURL(url));
      photoUrls.current.clear();
      setPhotos([]);
      setPreviewUrl(undefined);
      setPriceInput("");
      setItemTitle("");
      setDescription("");
      setDimensions(blankDimensions);
      setSellyQuestions([]);
      setSellyAnswers({});
      suggested.current = null;
      setReview(undefined);
      setStep(0);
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
      noValidate
    >
      <fieldset disabled={publishing} className={styles.sellyFlow}>
        <ol className={styles.sellySteps} aria-label="Listing steps">
          {steps.map((label, index) => (
            <li key={label} aria-current={index === step ? "step" : undefined} data-done={index < step}>
              {label}
            </li>
          ))}
        </ol>
        <div className={styles.sellyColumns}>
          <section
            className={styles.photoSection}
            data-compact={step !== 0}
            hidden={step !== 0 && !photo}
            aria-label="Listing photos"
          >
            <div className={styles.photoWell}>
              {preview ? (
                <>
                  <h2 className="sr-only" tabIndex={-1} ref={step === 0 ? stepTitle : undefined}>
                    Review your photos
                  </h2>
                  {/* eslint-disable-next-line @next/next/no-img-element -- The selected photo is a local blob URL. */}
                  <img src={preview.url} alt="Preview of the selected listing photo" width={520} height={325} />
                </>
              ) : (
                <div className={styles.photoPlaceholder}>
                  <span className={styles.cameraMark}>
                    <CameraIcon aria-hidden="true" />
                  </span>
                  <h2 tabIndex={-1} ref={step === 0 ? stepTitle : undefined}>
                    Show me the item
                  </h2>
                  <p>A clear photo helps people picture how they might use it.</p>
                </div>
              )}
            </div>
            <input hidden type="file" accept="image/*" capture="environment" ref={camera} onChange={choosePhoto} />
            <input hidden type="file" accept="image/*" multiple ref={gallery} onChange={choosePhoto} />
            {photos.length > 1 && (
              <div className={styles.photoThumbnails} role="group" aria-label="Preview listing photos">
                {photos.map((item, index) => (
                  <button
                    className={styles.photoThumbnail}
                    type="button"
                    key={item.url}
                    aria-label={index === 0 ? "Preview cover photo" : `Preview photo ${index + 1}`}
                    aria-pressed={item === preview}
                    onClick={() => setPreviewUrl(item.url)}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- Local blob thumbnail. */}
                    <img src={item.url} alt="" width={54} height={54} />
                  </button>
                ))}
              </div>
            )}
            <div className={styles.actions} hidden={step !== 0}>
              <button
                className={photo ? styles.secondary : styles.primary}
                type="button"
                disabled={preparingPhoto || galleryFull}
                onClick={() => camera.current?.click()}
              >
                <CameraIcon aria-hidden="true" /> {photo ? "Take another" : "Take photo"}
              </button>
              <button
                className={styles.secondary}
                type="button"
                disabled={preparingPhoto || galleryFull}
                onClick={() => gallery.current?.click()}
              >
                <PhotoIcon aria-hidden="true" /> Pick from gallery
              </button>
              {preview && preview !== photo && (
                <button
                  className={styles.textButton}
                  type="button"
                  disabled={preparingPhoto}
                  onClick={() => makeCover(preview)}
                >
                  Make cover
                </button>
              )}
              {preview && (
                <button
                  className={styles.textButton}
                  type="button"
                  disabled={preparingPhoto}
                  onClick={() => removePhoto(preview.url)}
                >
                  Remove photo
                </button>
              )}
            </div>
            {step === 0 && !preparingPhoto && (
              <p className={styles.sellyNote}>
                {photos.length}/{maxListingPhotos} photos
                {photos.length ? " · The first photo is the cover" : " · Show the item from different angles"}
              </p>
            )}
            {preparingPhoto && <p role="status">Preparing photos…</p>}
            {photoError && (
              <p className={styles.error} role="alert">
                {photoError}
              </p>
            )}
          </section>
          <div className={styles.sellyBody}>
            {step === 0 && !photo && (
              <figure className={styles.photoExample}>
                <NextImage
                  src="/studio/example-photo.webp"
                  alt="A cabinet door photographed in daylight with all four corners visible"
                  width={590}
                  height={443}
                  unoptimized
                />
                <figcaption>Frame the whole item so buyers can see its shape and condition.</figcaption>
              </figure>
            )}
            {step === 0 && photo && (
              <div className={styles.sellyDraft}>
                <button
                  className={styles.primary}
                  type="button"
                  disabled={drafting || preparingPhoto}
                  onClick={() => void askSelly()}
                >
                  <SparklesIcon aria-hidden="true" /> {drafting ? "I’m looking at your photo…" : "Draft my listing"}
                </button>
                <p className={styles.sellyNote} role="status">
                  {drafting
                    ? "I’m looking for details that will help a buyer decide."
                    : "I’ll use your cover photo to draft the details and estimate the size."}
                </p>
                {draftError && (
                  <p className={styles.error} role="alert">
                    {draftError}
                  </p>
                )}
              </div>
            )}
            <section
              className={`${styles.formFields} ${styles.stepContent}`}
              hidden={step !== 1}
              aria-label="Listing details"
            >
              <div>
                <h2 tabIndex={-1} ref={step === 1 ? stepTitle : undefined}>
                  Tell me a little about it
                </h2>
              </div>
              {sellyQuestions.length > 0 && (
                <div className={styles.sellyQuestion} id="selly-description-guide">
                  {sellyQuestions.map(({ prompt, options }, index) => (
                    <div
                      key={`${index}:${prompt}`}
                      className={styles.sellyFollowUp}
                      role="group"
                      aria-labelledby={`selly-question-${index}`}
                    >
                      <p id={`selly-question-${index}`}>{prompt}</p>
                      {options.length > 0 && (
                        <div className={styles.sellyAnswers}>
                          {options.map(option => (
                            <button
                              key={option.label}
                              type="button"
                              className={styles.secondary}
                              aria-pressed={sellyAnswers[index] === option.label}
                              onClick={() =>
                                setSellyAnswers(previous => ({
                                  ...previous,
                                  [index]: previous[index] === option.label ? "" : option.label,
                                }))
                              }
                            >
                              {option.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                  <small>
                    {sellyQuestions.some(question => question.options.length)
                      ? "I’ll add the answers you choose. You can skip them or write your own details."
                      : "Tell me what you know in the description below."}
                  </small>
                </div>
              )}
              <label className={styles.field}>
                What is it?
                <input
                  name="title"
                  placeholder="Oak side table"
                  maxLength={80}
                  value={itemTitle}
                  onChange={event => setItemTitle(event.target.value)}
                  required
                />
              </label>
              <label className={styles.field}>
                What should the next owner know?
                <textarea
                  name="description"
                  rows={3}
                  placeholder="A few scratches on top, still sturdy."
                  maxLength={1200}
                  value={description}
                  onChange={event => setDescription(event.target.value)}
                  aria-describedby="selly-description-guide"
                  required
                />
              </label>
              {!sellyQuestions.length && (
                <p id="selly-description-guide" className={styles.sellyNote}>
                  {descriptionPrompt(itemTitle)}
                </p>
              )}
              {answerDetails.length > 0 && <p className={styles.sellyNote}>{answerDetails.join(" ")}</p>}
              <div className={styles.field}>
                <label htmlFor="listing-dimensions">
                  Dimensions <span>Optional</span>
                </label>
                <div className={styles.dimensionEntry}>
                  <input
                    id="listing-dimensions"
                    name="dimensions"
                    placeholder={dimensions.unit === "cm" ? "30 × 20 × 12" : "12 × 8 × 5"}
                    maxLength={maxListingDimensionsLength}
                    value={displayedDimensions}
                    onChange={event =>
                      setDimensions(previous => ({
                        ...previous,
                        value: event.target.value,
                        sourceUnit: previous.unit,
                        estimated: false,
                        edited: true,
                      }))
                    }
                    aria-describedby="dimensions-guide"
                  />
                  <select
                    aria-label="Dimension unit"
                    value={dimensions.unit}
                    onChange={event => {
                      const unit: DimensionUnit = event.target.value === "in" ? "in" : "cm";
                      setDimensions(previous => ({
                        ...previous,
                        unit,
                        sourceUnit: previous.value ? previous.sourceUnit : unit,
                      }));
                    }}
                  >
                    <option value="cm">cm</option>
                    <option value="in">inches</option>
                  </select>
                </div>
                <p className={styles.sellyNote} id="dimensions-guide">
                  {dimensions.estimated
                    ? "I estimated this from the photo. Please check the size."
                    : "Enter the length, width and height where relevant."}
                </p>
              </div>
              <input type="hidden" name="dimensions_estimated" value={dimensions.estimated ? "1" : "0"} />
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
              <details className={styles.details}>
                <summary>Item story and funded-request settings</summary>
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
            </section>
            <section
              className={`${styles.formFields} ${styles.stepContent}`}
              hidden={step !== 2}
              aria-label="Review listing"
            >
              <h2 tabIndex={-1} ref={step === 2 ? stepTitle : undefined}>
                Ready to pass it on?
              </h2>
              {review && (
                <div className={styles.reviewSummary}>
                  <div>
                    <h3>{review.title}</h3>
                    <strong>{formatHbar(review.price)}</strong>
                  </div>
                  <p>{review.description}</p>
                  {review.dimensions && (
                    <p>
                      <strong>{review.dimensionsEstimated ? "Estimated dimensions" : "Dimensions"}</strong>{" "}
                      {review.dimensions}
                    </p>
                  )}
                  <p className={styles.sellyNote}>{review.pickup}</p>
                </div>
              )}
              {step === 2 && paid && (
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
            </section>
            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
            <div className={styles.wizardActions}>
              {step > 0 && (
                <button className={styles.secondary} type="button" onClick={() => goToStep(step - 1)}>
                  Back
                </button>
              )}
              <button
                className={step === 0 ? styles.textButton : styles.primary}
                type="submit"
                disabled={preparingPhoto || publishing || (step === 2 && paid && !payout)}
              >
                {publishing
                  ? "Publishing…"
                  : step === 2
                    ? "Publish listing"
                    : step === 1
                      ? "Review listing"
                      : photo
                        ? "Add details myself"
                        : "Add details without a photo"}
              </button>
            </div>
          </div>
        </div>
      </fieldset>
    </form>
  );
}
