# Bodybeat brand assets

The approved motion badge uses a warm-white sweeping figure, lime and lilac motion arcs, and a lilac border around a dark-purple rounded square. The primary logo includes the exact project name, **Bodybeat**. The icon contains no text. Native Codex ImageGen produced all three source images; exports were derived with the `create-image-assets` skill.

## Sources and generation briefs

- `image-assets/sources/logo-source.png`: Preserve the approved Option 1 motion badge: a warm-white sweeping figure, lime arc at upper left, lilac arc at right, rounded dark-purple badge, lilac border, and large rounded **Bodybeat** lettering across the bottom. Use lime for “Body” and lilac for “beat”. Transparent outside the badge; opaque inside. No labels, extra copies, slogans, or ground shadows.
- `image-assets/sources/icon-source.png`: Create the matching text-free icon. Enlarge and center the sweeping figure; simplify each colored arc to one broad shape and remove tiny flecks and thin highlight lines. Preserve the rounded purple badge and lilac border. No letters, monograms, or glyphs. Transparent outside the badge.
- `image-assets/sources/social-source.png`: Create wide social artwork using the approved sweeping figure and two colored arcs on the left, large **Bodybeat** lettering on the right, and the exact line **Move with the music.** beneath it. Use a self-contained dark-purple plaque with a lilac boundary and transparent exterior.

Palette: dark purple `#100d1d`, lime `#c8ff7a`, lilac `#d5a0ee`, and warm white. The sources include restrained highlights rather than requiring exact flat color values.

## Exports and integration

`manifest.json` lists the generated files and their dimensions. `web-seo/site.webmanifest` is the browser manifest; these are separate files.

- `logo/logo-1024.png`: square primary logo export.
- `icon/icon-1024.png`: text-free icon export.
- `web-seo/favicon/`: 16, 32, and 48 px PNGs and a three-frame ICO.
- `web-seo/`: Apple touch icon, 192/512 px web icons, and a 1200 × 630 social image.
- Repository-root `logo.png`: primary badge cropped with a 24 px transparent margin, displayed in the README.

`index.html` references the favicon, touch icon, web manifest, and Open Graph/Twitter images. Social URLs use the public `https://bodybeat.tsilva.eu` hostname. The manifest uses the app's purple theme and background; icons declare `purpose: any` because their transparent rounded corners are not maskable artwork. A web manifest does not provide offline support.

The sources retain alpha. The social export is composited over the app background so social platforms display a consistent result. The logo and icon were checked on white, off-white, app purple, GitHub dark, and checkerboard backgrounds, including thumbnail and favicon sizes.

To recreate the base exports from the repository root:

```sh
python3 /Users/tsilva/.agents/skills/private-skills_create-image-assets/scripts/derive_assets.py \
  --logo-source image-assets/sources/logo-source.png \
  --icon-source image-assets/sources/icon-source.png \
  --social-source image-assets/sources/social-source.png \
  --out-dir public/brand --root-dir . --project-name Bodybeat \
  --targets web-seo --sync-root-logo
```

After derivation, restore the purple web-manifest colors and root scope/start URL, use `purpose: any`, composite the social export over `#100d1d`, crop root `logo.png` to its visible badge with a modest transparent margin, and update its dimensions in `manifest.json`. Preserve the source PNGs.

## License

[MIT License](../../LICENSE).
