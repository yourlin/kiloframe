# Selected Muse Studio assets

Replaced on 2026-11-07 for the aws-samples review: the logo is drawn programmatically (Pillow vector shapes, same coral #FC6C48 pinwheel idea); the seven photos were regenerated with the sample's own Z-Image-Turbo endpoint on SageMaker (ml.g7.2xlarge, seed 2026; prompts in /tmp/kf-assets/*.json at the time). The earlier ImageGen versions are no longer used.

## Aperture logo

- Selected concept: `muse-logo-selected.png`.
- Website asset: `../web/public/brand/muse-symbol.png`, transparent PNG.
- Final export prompt: “Prepare the user-selected logo for website use. Return just the coral four-petal emblem on a transparent square canvas with 8% padding. Preserve the emblem's exact design and orientation from the reference. Omit the wordmark and the smaller duplicate. Clean edges, coral orange, no shadow.”
- Reference: the selected logo concept was supplied to ImageGen as an image input.

## Botanical inspiration

- Website asset: `../web/public/brand/botanical-still-life.png`.
- Production brief: white camellia flowers with dark green leaves in a ribbed clear glass vase on a wooden table; cinematic late-afternoon golden sunlight through a textured window; shadows on a warm beige wall; premium still-life editorial photography; no text or UI; landscape 4:3; centered subject.
- Reference: `cinematic-studio-selected.png` supplied as visual guidance.
- Use: clearly labeled example on an image studio without results, and subdued login background. Never stored as a user's generated result.

## Music presentation art

- Website asset: `../web/public/brand/music-cover.png`.
- Production brief: abstract editorial music cover, coral vermilion paper-cut waves against dark charcoal with muted blue accents, premium jazz album mood, landscape 1536 × 1024, no UI or text.
- Use: generic presentation background for audio cards, with the real user track and title.
