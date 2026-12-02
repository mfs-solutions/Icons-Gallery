CREATE TABLE export_options (
  art_style TEXT NOT NULL,
  resolution INTEGER NOT NULL,
  background TEXT NOT NULL,
  format TEXT NOT NULL,
  PRIMARY KEY (art_style, resolution, background, format),
  CHECK (format IN ('svg', 'png', 'webp', 'jpeg')),
  CHECK (
    (format = 'svg' AND resolution = 0 AND background = 'original')
    OR
    (format IN ('png', 'webp', 'jpeg') AND resolution IN (300, 512, 1000)
      AND background IN ('transparent', 'white', 'black')
      AND NOT (format = 'jpeg' AND background = 'transparent'))
  )
);

CREATE TABLE seed_styles (name TEXT NOT NULL);
INSERT INTO seed_styles VALUES ('Colourful Flat Product Illustrations'), ('Filled / Solid'), ('Colourful Flat'),
  ('3D Illustrations'), ('Animated'), ('Brand Logos');
CREATE TABLE seed_resolutions (value INTEGER NOT NULL);
INSERT INTO seed_resolutions VALUES (0), (300), (512), (1000);
CREATE TABLE seed_backgrounds (value TEXT NOT NULL);
INSERT INTO seed_backgrounds VALUES ('original'), ('transparent'), ('white'), ('black');
CREATE TABLE seed_formats (value TEXT NOT NULL);
INSERT INTO seed_formats VALUES ('svg'), ('png'), ('webp'), ('jpeg');

INSERT INTO export_options (art_style, resolution, background, format)
SELECT style.name, resolution.value, background.value, format.value
FROM seed_styles AS style
CROSS JOIN seed_resolutions AS resolution
CROSS JOIN seed_backgrounds AS background
CROSS JOIN seed_formats AS format
WHERE
  (format.value = 'svg' AND resolution.value = 0 AND background.value = 'original')
  OR
  (style.name != 'Animated' AND format.value != 'svg' AND resolution.value != 0
    AND background.value != 'original'
    AND NOT (format.value = 'jpeg' AND background.value = 'transparent'));
DROP TABLE seed_styles;
DROP TABLE seed_resolutions;
DROP TABLE seed_backgrounds;
DROP TABLE seed_formats;

CREATE TABLE icon_collections (
  prefix TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  license TEXT,
  license_url TEXT,
  author TEXT,
  source_version TEXT NOT NULL,
  object_key TEXT NOT NULL,
  sha256 TEXT NOT NULL
);
