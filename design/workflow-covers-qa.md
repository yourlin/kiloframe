# Workflow covers — 2026-11-04

final result: passed

Scope: generated artwork, template and workflow cover settings, paper-theme desktop/mobile UI.

## Artwork

Five separate ImageGen assets were generated and visually inspected: cinema (coastal traveler), music (microphone/tape), portrait (studio speaker), product (amber bottle), design (lily/paper). Final local JPEGs are in `web/public/workflow-covers/`, optimized to 1200px wide; original PNGs remain in the generation library. Each card uses a real image with a centered 16:9 crop. The category registry is `shared/workflow-covers.ts`.

## Implemented behavior

- Built-in templates receive category-based default artwork and per-user cover overrides.
- User templates and existing workflows support preset selection, JPEG/PNG/WebP upload up to 5 MB, and reset.
- Template cards on Home, Workflows and Wizard show covers; workflow lists and recent canvases show stored thumbnails.
- Workflow cover controls are available in the list and editor toolbar.
- Creating a workflow from a template inherits its cover. Saving a source workflow as a template inherits its cover when the template has none. Graph saves preserve cover settings.
- Uploaded bytes are stored persistently and served through authenticated URLs. Cover values are restricted to bundled artwork or authorized uploads; no arbitrary external URLs.

## Browser evidence and iteration

- `qa-workflow-covers/template-gallery.jpg`: final three-column template gallery with the product template cover saved.
- `qa-workflow-covers/cover-picker.jpg`: final desktop picker showing all five artworks and a fully visible save action.
- `qa-workflow-covers/picker-mobile.jpg`: final picker at requested 390 × 844 CSS viewport, body scroll with visible save/cancel footer. Temporary override reset afterward.
- The first homepage image treatment was cropped to 112px by a later stylesheet; increased selector specificity restores 16:9.
- The first picker exceeded the viewport; centered the dialog, bounded its body, reduced preview size, and used five desktop thumbnail columns. Rechecked after the fix.
- Added title padding after the mobile check to keep long names clear of the close control.
- Browser verified preset selection, successful template/workflow saves, persistence after reload, and access to the saved product cover from the editor. No graph execution or deployment was triggered.
- Final console error capture was empty. Actual upload persistence, image serving and unauthorized access were verified through Fastify integration tests rather than OS file-picker automation.

## Checks

Full-workspace TypeScript, changed-file ESLint, and production frontend build passed. Eight relevant backend tests passed, covering template validity, private defaults/overrides, graph-update preservation, project authorization, persistent uploaded images, image response bytes, invalid image content, and rejected foreign/script URLs.

Typography and existing paper tokens are retained. Artwork subjects and crop safety were inspected directly; the preview and rendered card crops retain the intended subject. No outstanding P0/P1/P2 finding in the tested scope. No whole-site or dark-theme acceptance is claimed.
