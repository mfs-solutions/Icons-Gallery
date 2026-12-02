from __future__ import annotations

import argparse
import io
import sys
from pathlib import Path

from PIL import Image, ImageDraw

ASSET_DIR = Path(__file__).resolve().parents[1] / "public" / "assets"
SUPPORTED_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}
CANVAS_SIZE = 300
BADGE_INSET = 12
PRODUCT_SCALE = 0.60
REMBG_SESSION = None


def remove_background(image: Image.Image) -> Image.Image:
    rgba = image.convert("RGBA")
    alpha = rgba.getchannel("A")
    if alpha.getextrema()[0] < 255:
        return rgba

    try:
        from rembg import new_session, remove
    except ImportError as error:
        raise RuntimeError(
            "Opaque source images require AI background removal. Install dependencies with: "
            "python -m pip install -r scripts/requirements-fashion-import.txt"
        ) from error

    global REMBG_SESSION
    if REMBG_SESSION is None:
        REMBG_SESSION = new_session("u2net")

    buffer = io.BytesIO()
    rgba.save(buffer, format="PNG")
    result = remove(buffer.getvalue(), session=REMBG_SESSION)
    return Image.open(io.BytesIO(result)).convert("RGBA")


def make_badge(image: Image.Image) -> Image.Image:
    foreground = remove_background(image)
    alpha = foreground.getchannel("A")
    bbox = alpha.getbbox()
    if bbox is None:
        raise ValueError("Background removal produced an empty image")

    foreground = foreground.crop(bbox)
    badge_diameter = CANVAS_SIZE - 2 * BADGE_INSET
    product_limit = round(badge_diameter * PRODUCT_SCALE)
    foreground.thumbnail((product_limit, product_limit), Image.Resampling.LANCZOS)

    badge = Image.new("RGBA", (CANVAS_SIZE, CANVAS_SIZE), (255, 255, 255, 0))
    mask_scale = 4
    large_mask = Image.new("L", (CANVAS_SIZE * mask_scale, CANVAS_SIZE * mask_scale), 0)
    inset = BADGE_INSET * mask_scale
    ImageDraw.Draw(large_mask).ellipse(
        (inset, inset, CANVAS_SIZE * mask_scale - inset, CANVAS_SIZE * mask_scale - inset),
        fill=255,
    )
    badge.putalpha(large_mask.resize((CANVAS_SIZE, CANVAS_SIZE), Image.Resampling.LANCZOS))

    position = (
        (CANVAS_SIZE - foreground.width) // 2,
        (CANVAS_SIZE - foreground.height) // 2,
    )
    badge.alpha_composite(foreground, position)
    return badge


def validate_output(path: Path) -> None:
    with Image.open(path) as output:
        if output.format != "WEBP" or output.size != (CANVAS_SIZE, CANVAS_SIZE) or output.mode != "RGBA":
            raise ValueError(f"Invalid output format, dimensions, or color mode: {path}")
        alpha = output.getchannel("A")
        corners = ((0, 0), (CANVAS_SIZE - 1, 0), (0, CANVAS_SIZE - 1), (CANVAS_SIZE - 1, CANVAS_SIZE - 1))
        if any(alpha.getpixel(point) != 0 for point in corners):
            raise ValueError(f"Badge exterior is not transparent: {path}")


def import_image(source_path: Path, output_dir: Path, overwrite: bool) -> str:
    output_path = output_dir / f"{source_path.stem}.webp"
    if output_path.exists() and not overwrite:
        return f"SKIP {output_path.name}: already exists (use --overwrite to replace)"

    with Image.open(source_path) as source:
        if source.size != (1024, 1024):
            raise ValueError(f"Expected a 1024x1024 source, got {source.size}")
        output = make_badge(source)

    output.save(output_path, format="WEBP", quality=96, method=6, exact=True)
    validate_output(output_path)
    return f"OK   {output_path}"


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Convert downloaded product images into STRICTRULES.MD circular WebP assets."
    )
    parser.add_argument("input_dir", type=Path, help="Folder of 1024x1024 images named after their product")
    parser.add_argument("--output-dir", type=Path, default=ASSET_DIR, help="Destination folder (default: public/assets)")
    parser.add_argument("--overwrite", action="store_true", help="Replace existing output WebPs")
    args = parser.parse_args()

    if not args.input_dir.is_dir():
        parser.error(f"Input folder does not exist: {args.input_dir}")

    sources = sorted(
        path for path in args.input_dir.iterdir()
        if path.is_file() and path.suffix.lower() in SUPPORTED_EXTENSIONS
    )
    if not sources:
        parser.error(f"No supported images found in {args.input_dir}")

    args.output_dir.mkdir(parents=True, exist_ok=True)
    failed = 0
    for source_path in sources:
        try:
            print(import_image(source_path, args.output_dir, args.overwrite))
        except Exception as error:
            failed += 1
            print(f"FAIL {source_path.name}: {error}", file=sys.stderr)

    succeeded = len(sources) - failed
    print(f"Processed {succeeded}/{len(sources)} image(s); {failed} failed.")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
