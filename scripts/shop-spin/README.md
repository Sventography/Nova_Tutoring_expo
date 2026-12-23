# Shop turntables

Hoodies use a separate front and back pair per color in `assets/hoodies`. The turntable generator leaves those files untouched. The remaining gallery uses a 480 px front still and a 6 × 6 JPEG sheet of 160 px frames at 10° intervals. Only the active viewer requests a sheet. Horizontal movement scrubs the angle, while vertical movement stays with the parent scroll view. The existing product photography is a separate view. The render assets are standard Git blobs so the packager can always resolve them. Re-run the gallery test after adding a product or changing an option.

## Rebuild previews

The checked-in images are sufficient to run the app. Rebuilding them separately needs Node, the project dependencies, Playwright and Chromium. Restore Git LFS for the two original pillow photographs. For a local inspection, use the following from the repository root with Playwright available to Node.

```sh
node scripts/shop-spin/render.cjs --quick tee_nova_glow_maroon keychain_lunis
node scripts/shop-spin/render.cjs tee_nova_glow_maroon keychain_lunis
node scripts/test-merch-spins.cjs
```

The quick command writes six-angle contact sheets into the system temporary directory. A normal invocation without SKUs rebuilds every poster and sheet. CHROMIUM_PATH can select a local Chromium executable. SHOP_ART can supply the directory containing the hydrated original pillow PNGs. Ship changes to the manifest and posters together. Review both the front and back of every new design.

## Visual fidelity

These procedural models are illustrative. The original apparel, artwork, and catalog photography guided the shapes and decoration. The new charm prints use transparent character illustrations. The original medallion and the openwork comet are separate designs. The original pillow prints remain distinct from the new charms. Plain reverses, finishes, seams, fit, colors, phone openings, and charm hardware need supplier review. The camera cutout is representative across phone models. Preview artwork is not a fulfillment file.

Use the app's physical merchandise flow for purchases. The preview and photographer's renders do not establish stock. See the pending review in `supabase/pending-review/MERCH_VARIANTS.md`.
