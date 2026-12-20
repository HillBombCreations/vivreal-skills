# Portal UI rules: cards and social posts

Part of the owners' UI rules, split by kind of screen (index: `../ui-rules.md`). Read `core.md`
first: it holds the rules every screen keeps, the paths every "Use" below is read from, the
framing rule and the gaps list.

## 1. Cards: products and orders (7)

- **CARD-1. Show a thing the way the place it lives shows it.** A product is the site engine's own
  product card in the shop's look, on Sales and on every channel's product list; its name is as the
  owner typed it (TITLE-5). (UF-097) Use: `ShopProductCard`
  (`src/components/Integrations/Pages/Stripe/Components/ShopProductCard.tsx`).
- **CARD-2. Products and orders are one card family:** the same shell, divider, tray, chips, "..."
  button and state words. (UF-032, UF-105, UF-107) Use: `Card variant="tile"`
  (`src/components/UI/card.tsx`), `Chip` and `StateChip`
  (`src/components/Universal/StateChip/index.tsx`); the order card is the reference
  (`src/components/Integrations/Pages/Stripe/Components/OrderCard.tsx`). Gap G3: the product card
  still hand-writes its tile classes (`renderProduct.tsx`); never copy them into new work.
- **CARD-3. Every card in a list is the same shape:** the same header height, type scale and casing,
  whatever the data. A card that lists items shows the same fixed number of item lines on every
  card (about two), then "and n more", so every card in a row is the same height; cards are not
  stretched to equal height around uneven content (owners, 2026-11-19). Check with 1, 2 and 4 or
  more items at 390 and 1440. (UF-111) Use: `Card variant="tile"`; gap G3 for the fixed-lines
  header (`OrderItems.tsx` shows one to three lines today, so its height follows the data).
- **CARD-4. A number lives on the thing it counts,** never in a second place such as a summary strip.
  (UF-002, UF-015) Use: the thing itself (a site's views sit on its tile,
  `src/components/Dashboard/SiteTiles/index.tsx`).
- **CARD-5. The common action is on the card; a rare or risky one lives in its "..." menu.** (UF-096,
  UF-098) Use: the product card's tray and menu
  (`src/components/Integrations/Pages/Stripe/Components/renderProduct.tsx`).
- **CARD-6. The chrome is quiet and the customer's content is rich:** no border, corner and padding
  furniture around a name; the detail goes into the thing the customer made. (UF-051) Use:
  `PostShell` (`src/components/Integrations/Pages/Social/Components/PostShell.tsx`).
- **CARD-7. Phones get the full card, never a cut-down one.** (UF-098) Use: the same card component at
  every width (`renderProduct.tsx`).

## 10. Social post previews (6)

- **SOC-1. A post is drawn close to its platform:** that platform's post layout and proportion, its
  mark, and its likes, comments and shares shown the way it shows them, read only (owners,
  2026-11-19). (UF-051, UF-112) Use: `PostShell` and the per-platform cards
  (`InstagramPostCard.tsx`, `FacebookPostCard.tsx`, `TikTokPostCard.tsx`, `LinkedInPostCard.tsx`, in
  `src/components/Integrations/Pages/Social/Components/`).
- **SOC-2. No fake buttons:** no like button, comment field or share control that looks live and does
  nothing. The mark and the counts are shown, never offered as controls. (UF-051, UF-112) Use:
  `PostShell`.
- **SOC-3. The state chip above and the result line below are the same on every post,** so scanning
  survives. (UF-051) Use: `PostShell` with `StateChip`.
- **SOC-4. Socials shows posts as a grid, the way the platforms do.** (UF-079) Use:
  `src/components/Social/Hub/SocialPostGrid.tsx`.
- **SOC-5. The same idea reaches products:** a thing is shown as its own channel shows it. (UF-097)
  Use: `ShopProductCard`.
- **SOC-6. Compose is one pass:** one caption with a per-platform change switch, several photos at
  once, no raw markup in a caption. (UF-011, UF-083, UF-084) Use: the composer
  (`src/components/Integrations/Pages/Social/Composer/`, `CaptionField.tsx`).
