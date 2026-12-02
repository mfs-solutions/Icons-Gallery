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
- **SVG settings**: Library SVGs retain their original size and background; these controls are unavailable for SVG. AI images are raster and cannot be exported as SVG; reset AI results before selecting SVG or Animated.

---

## 3. Core Working & Workflows

### A. Library-Based Search ("Send & Generate")
1. **Input Parsing**: Splits user keywords (comma or newline separated), trims whitespace, removes duplicates, and validates against the 25-keyword limit.
2. **Style-based fetching**: Searches curated Iconify collections matching the chosen style: Streamline Plump and Kameleon for product illustrations; MDI and Font Awesome Solid for filled icons; Flat Color Icons and Streamline Color for flat icons; with icons Soft 3D for 3D; Material Line for animated icons; and Simple Icons and SVG Logos for brands.
3. **Matching and animation**: Searches the keyword and a small set of close aliases. Animated results are returned only when their SVG contains animation markup. Some keywords have no matching result; the application reports this rather than substituting another style.
4. **Strict Isolation**: Library searches do not call Gemini AI. A transparent background cannot remove an existing background from an icon. Changing the style does not change existing results; search again to apply it.

### B. Explicit AI Generation ("Generate Using AI")
1. **User Authorization**: Triggered **only** when the user explicitly clicks the distinct gradient **"Generate Using AI"** button.
2. **Backend Proxy**: Securely invokes the Google Gemini image generation model (`gemini-3.1-flash-lite-image`) using server-side environment credentials (`GEMINI_API_KEY`).
3. **Asset Rendering**: Processes and scales the generated raster artwork into the user's selected resolution, background, and format.

---

## 4. Grouped Sections, Pagination & ZIP Export

- **Keyword Grouping**: Every submitted keyword has its own independent output section heading with total result counts.
- **Progressive "See More"**: Initial display shows 10 icons per section. Clicking "See More" reveals the next batch of 10 icons in new rows without affecting other keyword sections.
- **Bulk Selection & ZIP Export**: Individual checkboxes per card, section-level select/deselect toggles, and **"Download Selected ZIP"** packaging assets into structured folders (`Icon-Collection/Keyword/filename.ext`).
