# Muse Studio — page design coverage

The existing paper/editorial reference remains the default visual direction. The cinematic theme is retained. These changes refine the existing product and its real data; no fabricated user works or new backend services are introduced. Model deployment is a separate section within Settings at `/settings/deployments`.

| Page                                  | Design focus implemented                                                                                                                                                                                                                             |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workspace `/`                         | Editorial hero and composer; editable inspiration links; recent work; a clear route to the AI producer; actual task activity.                                                                                                                        |
| Image `/image`                        | A full-width asynchronous submission form: broad image brief and common generation options side by side; seed, references and sampling collapsed. Results are opened separately in Works.                                                            |
| Video `/video`                        | Separate idea/storyboard editing with broad writing space; compact shot, duration and resolution controls; optional reference and seed settings collapsed; submit without an inline preview.                                                         |
| Music `/music`                        | Bounded lyric editor and style/sound settings side by side; sampling settings collapsed; submit asynchronously and listen to the finished music in Works.                                                                                            |
| Chat `/chat` and `/chat/:id`          | Clear welcome and suggestion grouping; suggestions populate an editable input; mobile history drawer; sender remains separate from scrolling conversation.                                                                                           |
| Guided creation `/wizard`             | Goal-first template choice with media filters; a bounded three-step sequence; distinct configuration/review and execution states.                                                                                                                    |
| Workflows `/workflows`                | Template gallery separated from searchable personal workflows; creation feedback and error handling; keyboard-accessible template choices.                                                                                                           |
| Workflow editor `/workflows/:id`      | Flexible canvas with docked desktop controls; expandable small-screen node/inspector panels; visible close controls and Escape support; empty-canvas guidance.                                                                                       |
| Works `/works`                        | A gallery-led archive; separate media/status/search toolbar; sorting; result count; clear first-use and filtered-empty states.                                                                                                                       |
| Curation `/works/pick`                | Selection guidance, counts, larger comparison tiles and a sticky decision bar; deletion remains behind explicit in-product confirmation.                                                                                                             |
| Library `/library`                    | Searchable, filterable asset shelf; loading state, favorites, results and reset; quieter media cards with real upload and download actions.                                                                                                          |
| Tasks `/tasks`                        | Actionable status overview, independent module/status/search controls, keyboard-accessible task titles, progress table and inspectable details/logs.                                                                                                 |
| Projects `/projects`                  | Current-project lead-in, searchable project collection, smaller covers, explicit current state, and assets/creations/workflows grouped as readable metadata.                                                                                         |
| Settings `/settings`                  | Horizontal category navigation with overflow tabs; contextual descriptions; AWS account/access and base resources separated from deployment; notifications, model cache, agents, account and user controls retained; a dedicated appearance chooser. |
| Deployment `/settings/deploy/:module` | Bounded configuration work area with contextual deployment guidance and the real current endpoint; existing model/instance/cost review and submission retained.                                                                                      |
| Login                                 | Separate corner preferences, focused sign-in form, editorial brand story and media cues; real validation and authentication retained.                                                                                                                |

## Shared behavior

- Both theme palettes use the same page structure and semantic surface/color tokens.
- Core creation and management APIs remain connected. Design verification does not require submitting a cloud generation or a deployment.
- New copy is registered in both Chinese and English.
- Narrow layouts wrap collection controls, preserve table horizontal scrolling, offer chat history, and allow access to workflow panels.
- Collection empty states distinguish a first visit from a filter with no results and provide an appropriate next action.
- Mobile creator navigation scrolls to real form sections rather than hiding required inputs.

## Validation status

Code checks are recorded in `../design-qa.md`. Browser-rendered comparison, responsive screenshots, console checks and end-to-end interaction acceptance remain blocked because local browser access is disabled in Work settings. This document describes implemented design coverage, not visual acceptance.

## AWS resources and model deployments

- `/settings?tab=cloud` owns AWS identity, region, credentials, S3, execution role and notification infrastructure. Completed resource preparation is compact.
- `/settings/deployments` is an admin-only, studio-wide section reached from Settings navigation below AWS resources. There is no separate primary sidebar entry. It owns the three model endpoint cards, deployment status, adoption/deletion, inference provider, concurrency and model access token.
- `/settings/deploy/:module` retains the deployment configuration/review flow. Previously introduced `/deployments` and `/deployments/:module` links redirect into Settings.
- Both surfaces link to each other; unavailable prerequisites point back to AWS settings. Neither surface displays a project selector.
- Save payloads are scoped to the current section; deployment-written model/instance metadata is excluded from generic settings saves. AWS discovery no longer silently adopts model endpoints.
- Lifecycle updates are shared through the existing event stream with polling fallback. Cloud APIs and confirmation gates are retained.

Model deployment overview now uses compact summary cards, status icons and semantic borders. Endpoint management opens in a side drawer; runtime and manual configuration are collapsed by default. See `deployments-qa.md` for browser evidence.
