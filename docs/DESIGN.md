# Mobile-first Design

Trashure takes the visual language of a sunlit reuse catalog into
a mobile-first marketplace. Object photography gives each listing
its personality. Getty and Selly guide the two main tasks.

## Visual system

- Paper `#F7F5EE`, forest ink `#192B23`, moss `#335842`, pear
  `#E4E9B4`, and a warmer photo area for Sell.
- Instrument Serif for editorial headings and DM Sans for inputs,
  navigation and supporting copy. Both fonts are bundled locally.
- Design at 390 × 844 CSS pixels first. Use an 8 px spacing rhythm,
  48 px primary touch targets, thin borders, and 12–16 px corners.
- Keep the most important action in reach. Use brief reveals and
  respect reduced-motion preferences. Let photos and type establish
  hierarchy without decorative card grids.

## Sell

**What do you want to sell?** Selly leads a three-step walkthrough.
Take or select up to four photos, choose a cover, answer a few questions,
then review and publish. **Draft my listing** uses the cover to suggest
a title, a buyer-focused description, a size estimate and up to two
item-specific questions. Sellers can select answers to add them to the
description or write their own details. Sellers and buyers can switch
numeric dimensions between centimeters and inches.
The seller can also add details manually, with prompts
that adapt to the title. The seller confirms the listing facts. Paid
listings require a verified payout wallet.

## Get

**What do you want to get?** Getty starts with a goal, a budget, and
the option to include DIY builds. **Try an example** asks Nous for a fresh
goal of one or two sentences inspired by the current catalog. It fills
the editable goal and sets a sample budget of 0.006 HBAR. Getty recommends
one plan with real parts, costs, checks and missing items. The step diagrams
use an isometric view with numbers that match the parts list and arrows
that mark moving parts. **Generate photo previews** uses Nano Banana Pro
through Nous for a finished-build photo and an illustrated assembly sequence.
Both use published listing photos and the written steps. **Get this build**
opens checkout for the listed parts and offers separate budget inputs for
missing items. The photo-led catalog and direct buying are below the planner.
Catalog filters include pickup area, maximum HBAR price, free items,
condition and sort order. The selected filters stay in the URL.

## Navigation

Sell and Get are the two primary destinations. Both have an optional
Connect wallet button in the header. Orders and payment actions appear
where needed. Shared UI includes the agent introduction, action buttons,
listing tiles and order disclosures.

Selling activity separates the claimable payout balance, the seller’s
orders, and open buyer requests. Each order and negotiation shows its
title and status while collapsed. Expand a row to see its receipts,
actions or offer history.
Pickup threads give sellers the time and meeting-point fields and give
buyers the options to accept or request a change. Getty’s pickup summary
surfaces unread updates and agreed times across a build pack.

## Art direction and sample inventory

The built-in image generator made the two original mascots. Getty is a
pear-green clay seed holding a magnifier, and Selly is a terracotta clay
mushroom holding a blank price tag. Both have matte textures, simple
dot eyes and transparent backgrounds. Their WebP assets live in
`packages/nextjs/public/studio/`.

The six demo listings use individual, photo-real images of an oak cabinet
door, pine crates, a sage clamp lamp, a bouclé cushion, a birch stool,
and a dark green wire basket. The prompts used soft side light, chalk
plaster and worn wood in the style of a Scandinavian reuse catalog.
The listings are marked as demo inventory with illustrative photos.

Ten more demo listings use generated photographs of low trestles, a
pegboard, steel tray, cork roll, wooden turntable, canvas organizer,
wire dish rack, terracotta pots, handled board and dowel. The photos
use the same secondhand catalog lighting and are served through listing
storage. All ten are marked as demo inventory at 0.001 HBAR each.

## Mobile acceptance

Actual HTTPS deployment tested on a phone.
Portrait widths 320-430 CSS pixels.
No horizontal overflow.
Touch targets approximately 44px or larger.
Keyboard-safe inputs and safe-area spacing.
Gallery fallback if camera capture unavailable.
Upload progress and recoverable errors.
Mobile wallet deep link and return flow.
No registration screen or mandatory wallet on arrival.
Visible testnet status.
Accessible labels, contrast and status indicators.
