# Leonardo Image Import

This workflow uses Leonardo's free web app for image generation and the local importer for background removal and WebP packaging.

1. In Leonardo, generate a square 1024x1024 photorealistic product image. Use one product per image, with no people, hands, mannequin, branding, text, props, or lifestyle scene.
2. Download each result into one folder. Name each file with the exact output name below and use PNG or JPEG.
3. Install the importer dependencies once:

   ```sh
   python -m pip install -r scripts/requirements-fashion-import.txt
   ```

4. Import the whole folder:

   ```sh
   python scripts/import_fashion_webps.py /path/to/leonardo-downloads
   ```

The importer uses AI background removal for opaque downloads, places the complete product on a pure-white circular badge, makes the exterior transparent, and validates 300x300 RGBA WebP output at quality 96. Existing assets are skipped unless `--overwrite` is passed. The first opaque image triggers a one-time U2-Net model download.

Use a prompt like this, replacing the bracketed text with the specific product and its recognizable details:

> Premium photorealistic e-commerce studio product photograph of [PRODUCT], complete and instantly recognizable, with realistic materials, construction, and natural studio lighting. Center one product at a balanced scale; show the entire product without cropping. Plain pure-white background. No people, body parts, hands, mannequin, props, logos, labels, text, watermark, illustration, CGI, or 3D render.

Expected filenames for the remaining assets:

- `Bracelets.png`
- `Girls Thermal Top.png`
- `Girls Thermal Bottom.png`
- `Baby Vest - Jabla.png`
- `Compression Shorts.png`
- `Push-Up Bra.png`
- `Balconette Bra.png`
- `Plunge Bra.png`
- `Minimizer Bra.png`
- `Nursing - Maternity Bra.png`
- `Longline Bra.png`
- `Stick-On - Adhesive Bra.png`
- `Convertible Bra.png`
- `Shapewear.png`
- `Saree Shapewear - Petticoat.png`
- `Slip - Underdress.png`
- `Stockings.png`
- `Lingerie Set.png`
