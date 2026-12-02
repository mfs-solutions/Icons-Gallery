# Icons Gallery — Technical & Architectural Documentation

**Icons Gallery** is an enterprise-grade, high-throughput icon generation and batch export studio designed for modern digital product design teams. It combines robust multi-library open-source vector search (Iconify and Simple Icons) with on-demand Google Gemini AI generation.

---

## 1. UI & Design Architecture

### Visual Theme & Layout
- **Header**: Compact dark blue header (`bg-blue-950`) with white typography and a direct navigation toggle to the icon generator.
- **Background**: Pure white workspace background (`bg-white`) paired with subtle zinc card borders (`border-zinc-200`) following a professional Bento-grid structure.
- **Desktop Layout**: Two-column layout with the configuration/input panel fixed on the left and the output preview workspace on the right.
- **Mobile Layout**: Responsive vertical stacking ensuring zero horizontal overflow or clipping.

### Output Grid & Card Styling
- **Compact 50% Smaller Cards**: Optimized card dimensions with 1:1 square preview bounds.
- **10-per-row Layout**: High-density responsive grid (`lg:grid-cols-10`) displaying compact asset cards.
- **Download Icon**: Clean, minimal download icon button integrated directly into each card.
- **Dynamic Selection Count**: Displays real-time selection summaries (e.g., `5 icons selected` or `No icons selected`).

---

## 2. Configuration & Limits

- **Input Limit**: Maximum of **25 unique keywords** per batch (`ICON NAMES (UP TO 25)`), with real-time validation and counter.
- **Art Style Router**:
  - *Colourful Flat Product Illustrations*
  - *Filled / Solid*
  - *Colourful Flat*
  - *3D Illustrations*
  - *Animated*
  - *Brand Logos*
- **Raster resolutions**: 300 × 300 px, 512 × 512 px, 1000 × 1000 px.
- **Raster backgrounds**: Transparent, Solid White, or Solid Black for PNG and WEBP; JPEG supports Solid White and Solid Black only.
- **Export formats**: SVG, PNG, WEBP, JPEG. Animated library results are limited to SVG and must contain animation.
- **SVG settings**: Library SVGs retain their original size and background; these controls are unavailable for SVG. AI images are raster and cannot be exported as SVG; reset AI results before selecting SVG.
- **Database configuration**: The Worker reads valid style, resolution, background, and format combinations from the `export_options` D1 table. The dropdowns only show combinations present in that table. Update the table with a migration when changing supported combinations; unsupported browser export formats and SVG/JPEG combinations must not be added.

---

## 3. Core Working & Workflows

### A. Library-Based Search ("Send & Generate")
1. **Input Parsing**: Splits user keywords (comma or newline separated), trims whitespace, removes duplicates, and validates against the 25-keyword limit.
2. **Style-based fetching**: Searches curated Iconify collections matching the chosen style: Streamline Plump and Kameleon for product illustrations; MDI and Font Awesome Solid for filled icons; Flat Color Icons and Streamline Color for flat icons; with icons Soft 3D for 3D; Material Line for animated icons; and Simple Icons and SVG Logos for brands.
3. **Matching and animation**: Only exact icon names are returned (case-insensitive, treating spaces, underscores, and hyphens as equivalent). No synonyms, prefixes, suffixes, or approximate matches are substituted. Animated results must also contain animation markup. Each keyword is processed independently and reports when there is no exact match.
4. **Strict Isolation**: Library searches do not call Gemini AI. A transparent background cannot remove an existing background from an icon. Changing the style clears existing results.
5. **Background storage**: The Cloudflare Worker saves each fetched original SVG in R2 at `icons/<library-id>.svg` after returning search results. A conditional create prevents overwrites and duplicate objects for the same library ID, including concurrent searches. The object records the library ID and style as metadata. Different library IDs are separate icons even if their artwork looks identical; exported sizes, formats, and backgrounds are generated in the browser and are not stored.

Storage is best-effort: failures are logged and retried up to three times, and a later search can retry a failed save. Cloudflare may cancel background work after its execution limit, so this is not a guaranteed archive. Local Express development does not store library icons.

### B. Explicit AI Generation ("Generate Using AI")
1. **User Authorization**: Triggered **only** when the user explicitly clicks the distinct gradient **"Generate Using AI"** button.
2. **Backend Proxy**: Securely invokes the Google Gemini image generation model (`gemini-3.1-flash-lite-image`) using server-side environment credentials (`GEMINI_API_KEY`).
3. **Asset Rendering**: Processes and scales the generated raster artwork into the user's selected resolution, background, and format.

---

## 4. Cloudflare Workers Deployment

The Worker serves the built frontend and the `/api/` endpoints together. Library search uses Iconify and does not require a Gemini key.

1. In Cloudflare, activate R2 and create a private bucket named `icons-gallery-library` before deploying. R2 activation may require a billing setup; free usage is limited and usage above the free allowance can incur charges. The bucket name must match `wrangler.jsonc`.
2. In Cloudflare, create a **Worker** connected to this repository and select the desired production branch.
3. Use the repository root, `npm run build` as the build command, and `npx wrangler deploy` as the deploy command. Workers Builds installs dependencies from `bun.lock`. The Node and Bun versions are pinned by `.node-version` and `package.json`.
4. Optionally add `GEMINI_API_KEY` as a **Worker runtime secret** under Settings > Variables and Secrets. It must not be a `VITE_` variable or a build variable. Without it, library search remains available and AI generation returns a configuration error. Set `GEMINI_IMAGE_MODEL` as an optional runtime variable to override the default image model.
5. Before enabling AI, protect `/api/generate-ai-icon` with appropriate Cloudflare access controls and rate limits: the endpoint otherwise allows visitors to consume the configured Gemini quota. Gemini may incur charges independently of Cloudflare's free plan.

The D1 database `icons-gallery-options` must exist and migrations must be applied before deploying: `npx wrangler d1 migrations apply icons-gallery-options --remote`. To initialize local Worker data, use the same command with `--local`. The Express development server uses an in-memory database seeded from the migration, independently of remote D1.

The official `@iconify/json` catalog is stored as one JSON object per collection under `catalog/<version>/<prefix>.json` in R2; `icon_collections` in D1 indexes the collection names, source version, license and object key. Import an extracted official package with `node scripts/import-iconify.mjs <package-directory>` after authenticating Wrangler. The script skips unchanged indexed collections and can be rerun after an interrupted import. Iconify's collection data includes aliases and metadata. This archive is separate from the individually saved SVGs, and search continues to use the Iconify API; importing it does not automatically add styles or make all collections searchable in the app. Imported files may duplicate artwork also stored as individual SVGs. Check each collection's license and attribution requirements before redistribution.

For local Worker preview, run `npm run preview:cloudflare` after installing dependencies and applying the local migration. For local AI testing, put `GEMINI_API_KEY` in an untracked `.dev.vars` file. Do not commit credentials. Cloudflare's free plan has request and resource limits; deployment and provider availability are not guaranteed by the local build.

---

## 5. Grouped Sections, Pagination & ZIP Export

- **Keyword Grouping**: Every submitted keyword has its own independent output section heading with total result counts.
- **Progressive "See More"**: Initial display shows 10 icons per section. Clicking "See More" reveals the next batch of 10 icons in new rows without affecting other keyword sections.
- **Bulk Selection & ZIP Export**: Individual checkboxes per card, section-level select/deselect toggles, and **"Download Selected ZIP"** packaging assets into structured folders (`Icon-Collection/Keyword/filename.ext`).
