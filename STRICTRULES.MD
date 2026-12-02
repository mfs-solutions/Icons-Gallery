# PHOTOREALISTIC E-COMMERCE PRODUCT IMAGE GENERATION

## 1. PRIMARY OBJECTIVE

Generate modern, premium, genuine photographic product images specifically designed for e-commerce applications.

Every image must look like a professionally photographed real-world product, suitable for a modern international online shopping marketplace.

Prioritize:

- Product clarity and instant recognition.
- Modern and attractive presentation.
- Realistic product appearance.
- Premium commercial photography quality.
- Consistent visual identity across the entire image collection.
- Excellent visibility on desktop and mobile screens.

**The output must look like real product photography, NOT an icon illustration or computer-generated product render.**

## 2. PHOTOGRAPHIC STYLE

- Photorealistic commercial product photography appearance, faithfully representing real-world manufactured products. The result must be visually indistinguishable from premium professional studio product photography.
- Professional studio photography.
- Realistic physical materials, textures and surface details.
- Accurate product proportions and construction.
- Natural-looking studio lighting.
- Realistic reflections, highlights and shadows on the product itself.
- Sharp focus and high-resolution details.
- Premium e-commerce catalogue photography.
- Modern, clean and visually appealing presentation.

## 3. PRODUCT COMPOSITION

Product quantity must depend on the category and visual requirements.

- Use one product when a single product clearly represents the category.
- Use two products when a pair provides better visual representation, such as smartphones.
- Use up to three products when necessary to represent the category accurately.
- Never add products merely to fill empty space.
- All products must belong to the same category.
- Keep the composition centred, balanced and visually organized.
- Maintain consistent visual scale across the collection.
- Product composition should occupy approximately 55–65% of the circular badge's diameter.
- Adjust sizing according to the product's shape and aspect ratio.
- Never sacrifice product visibility to maintain a fixed size.
- Show every product completely without unwanted cropping.
- Use the most attractive and recognizable viewing angle.
- Prefer a three-quarter front view unless another angle better represents the product.
- Do not force identical camera angles when a different angle improves recognition.
- Maintain generous, balanced spacing.
- Avoid excessive overlapping or clutter.
- Maintain consistent badge dimensions, product scale, lighting direction and photographic quality across all images.
- Use consistent composition for products belonging to the same category.

## 4. E-COMMERCE VISUAL QUALITY — MANDATORY

Images are intended for modern e-commerce applications.

- Make products instantly recognizable, even at small display sizes.
- Prioritize clarity over artistic creativity.
- Use modern, premium and attractive product arrangements.
- Make products visually desirable and professionally presented.
- Maintain accurate colours and recognizable product details.
- Select category-appropriate photographic angles.
- Avoid dull, outdated, generic or confusing compositions.
- Ensure excellent visibility at 300 × 300 px and smaller mobile display sizes.
- Maintain consistent lighting, composition and visual weight across all categories.

## 5. PRODUCT ACCURACY

- Generate the actual product specified in the input.
- Preserve realistic physical construction and proportions.
- Use authentic materials such as metal, glass, plastic, fabric, rubber, leather and mesh.
- Include appropriate real-world product details such as buttons, ports, connectors, screens, seams and controls.
- Do not invent product features.
- Do not create physically impossible structures.
- Preserve natural product colours.
- Do not add unnecessary branding, logos, text or watermarks.
- Do not replace the requested product with a visually similar but different product.

## 6. BACKGROUND AND CIRCULAR BADGE — STRICT

The image MUST follow this exact background structure:

**Inside the circle:**

- Pure white (#FFFFFF).
- Perfect circular badge.
- No visible border, outline, ring or decorative edge.
- No background gradient.
- No added badge shadow.

**Outside the circle:**

- Fully transparent.
- RGBA alpha channel must be exactly 0.
- No black background.
- No grey background.
- No white square background.
- No checkerboard pattern.
- No residual background pixels.

The product must appear naturally positioned within the white circular area.

Preserve all product details, including white and light-coloured components.

## 7. STRICTLY PROHIBITED

Never generate:

- 3D renders.
- CGI or computer-generated product models.
- Vector illustrations.
- Flat illustrations.
- Cartoon or anime styles.
- Hand-drawn artwork.
- Artificial plastic-looking textures.
- Unrealistic reflections or lighting.
- Multiple unrelated products.
- People or human hands.
- Lifestyle scenes or environmental backgrounds.
- Decorative objects or unnecessary props.
- Captions, labels or typography.
- Watermarks.
- Cropped or distorted products.
- Visible borders, rings or outlines around the circular badge.
- Opaque backgrounds outside the circle.

## 8. IMAGE GENERATION SPECIFICATIONS

| Property | Requirement |
|---|---|
| Generation resolution | 1024 × 1024 px |
| Final resolution | 300 × 300 px |
| Final format | WebP |
| Colour mode | RGBA |
| Badge background | Pure white (#FFFFFF) |
| Exterior background | Fully transparent |
| Product positioning | Centred |
| Product visibility | Complete |
| Image quality | 96 |
| Visual style | Photorealistic |
| Composition | Category-dependent |

## 9. IMAGE PROCESSING REQUIREMENTS

After image generation:

- Generate transparent PNG with an actual alpha channel whenever supported.
- If transparency is unsupported, use reliable AI background removal.
- Never use simple black-pixel or white-pixel deletion.
- Preserve fine edges, transparent components and reflective surfaces.
- Accurately isolate the product from its background.
- Preserve the complete product without cropping.
- Place the product inside a perfect white circular badge.
- Make everything outside the circle genuinely transparent.
- Preserve original product colours and fine details.
- Never remove white product details during background removal.
- Never stretch or distort products.
- Maintain balanced product sizing.
- Use high-quality antialiasing around circular edges.
- Export as 300 × 300 RGBA WebP.
- Validate dimensions, format, alpha channel and image integrity.

Never pretend that black or white pixels are transparent.

## 10. FINAL QUALITY CONTROL

Reject and regenerate an image if:

- It looks like a 3D render or illustration.
- It does not resemble a real photographed product.
- The product is unclear or difficult to recognize.
- The product is incorrectly represented.
- The composition looks outdated or unattractive.
- The product is cropped or distorted.
- The background is not correctly processed.
- The exterior of the circle is not fully transparent.
- The product has lost important details.
- The image looks cluttered at small sizes.

## 11. FINAL DESIGN STANDARD

Every image must satisfy these six requirements:

**PHOTOREALISTIC + MODERN + PREMIUM + CLEAR + ATTRACTIVE + RECOGNIZABLE**

The final result must resemble professional product photography from a premium international e-commerce marketplace.

Visual accuracy and product recognition always take priority over decorative creativity.

**MANDATORY FINAL RULE: Generate genuine photographic product cutouts, positioned naturally inside a pure-white circular badge, with a completely transparent exterior. Never substitute illustrations, 3D renders or artificial-looking product images.**

## 12. EFFICIENT GENERATION WORKFLOW

- Minimize AI token use and unnecessary generation or processing steps.
- Use a concise, complete prompt that includes the required product, composition and visual specifications.
- Avoid redundant prompt revisions, exploratory variants, repeated checks and retry loops.
- Generate or regenerate only when needed to satisfy the mandatory requirements or correct a specific quality failure.
- Do not skip required image processing or final quality validation in the name of speed.
