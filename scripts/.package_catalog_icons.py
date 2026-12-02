from pathlib import Path

from PIL import Image, ImageDraw


SOURCE_DIR = Path(
    "/home/codespace/.copilot/session-state/7edf7a69-a6f8-4da4-a239-9ed90f4d6bbb/images"
)
OUTPUT_DIR = Path("public/assets")

ICONS = {
    "Smartphones": "image-196132df44db38a6.png",
    "Feature Phones": "image-1161bf78e312688c.png",
    "Refurbished Phones": "image-7ff4575e37015c4c.png",
    "Laptops": "image-ac581925e25a8fc3.png",
    "Desktops": "image-600f886ed87f68d1.png",
    "All-in-One PCs": "image-5b1e2310fa18d8cd.png",
    "Chromebooks": "image-5070002171e9c330.png",
    "Mini PCs": "image-1e8c05954b77eeb3.png",
    "Android Tablets": "image-d2d828de7cfdf97a.png",
    "iPads": "image-7b271e0669a667d8.png",
    "Windows Tablets": "image-f647f4ff7a7a7a82.png",
    "E-Readers": "image-0414d89bfa92dcba.png",
    "LED TVs": "image-87bb2d9f59b8a6fb.png",
    "OLED TVs": "image-3aafde95117ac453.png",
    "QLED TVs": "image-0d4af13ecc9f01b9.png",
    "Smart TVs": "image-4ec2fabdc4b11586.png",
    "DSLR": "image-079a8ad94f614613.png",
    "Mirrorless": "image-e0ef86f016282522.png",
    "Action Cameras": "image-ed092eedf80a9b93.png",
    "Camera Lenses": "image-cb2fe069ce71e77c.png",
    "Camera Accessories": "image-09b2c20f448b5ccf.png",
    "Headphones": "image-4e3491d8daa3a160.png",
    "Earbuds": "image-c8049d9581d98787.png",
    "Bluetooth Speakers": "image-20af63475abd8109.png",
    "Soundbars": "image-51ae8ecad3d67653.png",
    "Home Theatre": "image-393004cb39d9c5d2.png",
    "Processors": "image-394e5d174ed4e39a.png",
    "Motherboards": "image-d90e9cd86faa5889.png",
    "Graphics Cards": "image-ec116504bbfe7d67.png",
    "RAM": "image-334db865d94744cb.png",
    "Internal Storage": "image-ac53b03c8d0ac0c9.png",
    "External Storage": "image-641ce13f6730be35.png",
    "Routers": "image-eca1a2d7541032fb.png",
    "Modems": "image-402bf4dc227d1bc6.png",
    "Wi-Fi Extenders": "image-f2e5a1a29c6ed070.png",
    "Smartwatches": "image-a8f07f60bdd0a5df.png",
    "Fitness Bands": "image-849c5c04df1a46ce.png",
    "Smart Glasses": "image-7757e0ad4b3773cd.png",
    "Smart Rings": "image-d5911d332c8ce5a8.png",
    "Keyboards": "image-deef40497e0ef14c.png",
    "Mike": "image-5ee7420f34ac31c9.png",
    "Webcams": "image-05e772cbb51fe022.png",
    "USB Hubs & Docks": "image-c2556f839781fee9.png",
    "Laptop Bags": "image-61019c01ffcc99e2.png",
    "Monitor": "image-e299fbcc19dbe847.png",
    "Laptop and monitor holders": "image-cbd4c58a988a62d1.png",
    "Streaming Devices": "image-7f7d6a0e0f1a9504.png",
    "Projectors": "image-99ab013a0065497d.png",
    "TV Accessories": "image-f8e7ec3c7dc5d2cf.png",
    "Phone Cases & Covers": "image-59941b8a5dc9ddb1.png",
    "Screen Protectors": "image-6d8a6dcbf6ba2c2e.png",
    "Chargers & Cables": "image-ec2efb25c213d50a.png",
    "Power Banks": "image-50c68db396a1a613.png",
    "Phone Holders": "image-ef8e789100041f86.png",
    "Inkjet Printers": "image-830beb75bfba8b3e.png",
    "Laser Printers": "image-dce374653682a8c9.png",
    "Scanners": "image-d33b2fee3e65548a.png",
    "3D Printers": "image-0cafa69f9f03a91d.png",
    "Camera Drones": "image-92be92d309eb0188.png",
    "FPV Drones": "image-98d32c5594077e90.png",
    "Drone Accessories": "image-881fd53285b9a52e.png",
}


def main():
    if len(ICONS) != 61:
        raise ValueError(f"Expected 61 icon mappings, found {len(ICONS)}")

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    for product_name, filename in ICONS.items():
        source_path = SOURCE_DIR / filename
        if not source_path.is_file():
            raise FileNotFoundError(f"Missing generated source image: {source_path}")

        with Image.open(source_path) as source:
            if source.size != (1024, 1024):
                raise ValueError(f"Unexpected source dimensions for {product_name}: {source.size}")
            rgba = source.convert("RGBA").resize((300, 300), Image.Resampling.LANCZOS)

        mask_scale = 4
        mask = Image.new("L", (300 * mask_scale, 300 * mask_scale), 0)
        draw = ImageDraw.Draw(mask)
        inset = 12 * mask_scale
        draw.ellipse(
            (inset, inset, 300 * mask_scale - inset, 300 * mask_scale - inset),
            fill=255,
        )
        rgba.putalpha(mask.resize((300, 300), Image.Resampling.LANCZOS))
        rgba.save(
            OUTPUT_DIR / f"{product_name}.webp",
            format="WEBP",
            quality=96,
            method=6,
            exact=True,
        )

    print(f"Packaged {len(ICONS)} product icons.")


if __name__ == "__main__":
    main()
