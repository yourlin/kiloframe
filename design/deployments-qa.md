# Settings / model deployment visual QA — 2026-11-04

final result: passed

Scope: the requested settings navigation, deployment overview and endpoint drawer in the paper theme. This is not acceptance of every application page.

## Evidence and comparison

- Source/problem capture: `qa-deployments/before.jpg`, 1212 × 774 pixels.
- Final overview: `qa-deployments/after-desktop.jpg`, 1218 × 778 pixels; same authenticated account, route and theme, normal in-app browser viewport. Before/after were inspected together in one comparison input. The small default viewport difference does not affect the structural conclusions; no pixel-exact fidelity claim is made.
- Focused state/details capture: `qa-deployments/after-endpoints.jpg`, 1218 × 778 pixels.
- Responsive capture: `qa-deployments/after-mobile.jpg`, 384 × 831 pixels from a requested 390 × 844 CSS viewport. Browser reported innerWidth 390 and document scrollWidth 384; no horizontal overflow. Captures use the in-app browser's returned scaling; no density-sensitive comparison was used.

## Findings and fixes

1. P2: simultaneous global and settings left menus squeezed the overview. Settings categories now use a horizontal tab strip with overflow navigation.
2. P2: nested live status panels, repeated specs, endpoint lists and logs made narrow cards very tall. The overview now shows one status, model, instance and primary action per module. Endpoint runtime controls and logs open in a 640px drawer; advanced manual fields and global execution settings are collapsed.
3. P2: one updating endpoint was masked by the primary endpoint's idle status. The module summary now checks all endpoints and shows updating with a rotating icon and blue border. Idle uses a clock and amber border; active and error have green/red indicators.
4. P2: save control remained floating after switching away from the deployment tab. Deployment content now unmounts when inactive; browser check confirmed zero stray deployment save buttons on AWS resources.
5. P2: new endpoint capabilities displayed untranslated resource keys. Added localized labels for stem separation, video generation and avatar.

## Visual review

- Typography: compact headings retained; status labels and endpoint metadata readable.
- Spacing: three complete overview cards and execution disclosure fit in the desktop viewport; endpoint details no longer expand the overview card.
- Colors: paper surfaces and vermilion actions retained; runtime states have both icons and color distinctions.
- Assets: existing brand logo and icon library retained; no replacement artwork.
- Content: duplicate specification blocks removed; real live endpoints and lifecycle statuses retained.

## Browser interactions and checks

- Switched AWS resources → model deployments and back; route and selected tab matched.
- Opened and closed video endpoint drawer; all four real endpoints and runtime controls visible.
- Verified actual idle/update states; screenshot includes both.
- Checked desktop and narrow layout; temporary viewport override reset.
- Captured console error log: empty.
- Frontend typecheck, changed-file ESLint, production build and all 13 frontend tests passed.
- No configuration save, deployment, resource creation, deletion, or generation was executed during QA.

The initial expansion iteration still produced a tall video column; it was replaced by the drawer, recaptured and reviewed. No remaining P0/P1/P2 finding in the tested scope. Dark-theme acceptance and a whole-application audit are outside this scoped pass.
