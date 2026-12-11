# MetaMate UI: handover

These are presentational React pages for MetaMate. Each page takes data and state through props and reports user actions through callbacks. Pages don't fetch data, run timers or check permissions. The server drives all of that.

## Stack and scripts

- React 19, TypeScript (strict), Vite 6, Tailwind v4 (`@tailwindcss/vite`) and `lucide-react`. No other runtime libraries.
- Design tokens are plain CSS custom properties in `src/common/styles/tokens.css`. Every class starts with `mm-` and there is no CSS-in-JS. Components contain no hex colours: they use tokens only. The one exception is the orb shader's colour floats in `orb-sprite.ts`.
- The `@/` alias points to `src/`.

```bash
npm install
npm run dev        # opens the dev gallery: every page × state
npm run typecheck
npm run build
```

## Folder map

```
src/
  common/   assets (SVG logos) · fonts (self-hosted woff2) · styles (tokens.css, global.css)
            lib (types, format, orb-sprite) · hooks (useReducedMotion)
            components (Button, IconButton, Input, Textarea, Select, Modal, Pill, Avatar,
              AvatarStack, Table, Toast, EmptyState, ErrorState, Skeleton, ComingSoon,
              SegmentedControl, Logo, Orb, LineArt, DemoRow)
            layout (AdminShell, SupportShell)
  meeting/  ProspectLobbyPage · LiveMeetingPage · CloseScreenPage · components/ · types.ts
  request/  RequestDemoPage · components/OrbitStage
  support/  SupportDashboardPage · SupportTeamPage
  admin/    products/ (ProductsPage, NewProductModal, ProductDetailPage)
            people/   (PeoplePage, MemberModal, ClientModal)
            calendar/ (CalendarPage, ScheduleModal, components/AgentActivity)
            analytics/(AnalyticsOverviewPage, CallsPage, CallDetailPage, components/)
  errors/   NotFoundPage
  dev/      Gallery + main.tsx: DEV ONLY, delete when integrating
```

Every page has a named export. Each page has a `*.mock.ts` file next to it with sample data, and the mock data uses fictional names and `example.com` addresses only. Kebab-case file names apply to assets and fonts; component files are PascalCase to match their exports.

## Pages and props

Each props interface is documented with comments in the page file. Key props:

| Page | What drives it |
|---|---|
| `ProspectLobbyPage` | `demo` (`null` = invalid link) · `status`: early / ready / ended / cancelled · `camera` and `mic`: on / off / blocked · `joining` |
| `LiveMeetingPage` | `connection` · `aiState`: speaking / listening / thinking / silent · `talk`: idle / holding / locked · `escalation` (see below) · `screenState` · `audioBlocked` · `ended` · `fullscreen`. `screenVideo` takes the shared-browser track element (for example from LiveKit). |
| `CloseScreenPage` | `slots`, `rating`, `email`, `submitting`, `submitError`, `submitted`. There is no analytics link. |
| `RequestDemoPage` | `stage`: form / thinking / slots / booking / done · `steps` (completed agent steps, from the server) · `slots` (3 offered) · `booking` · `agentError` |
| `SupportDashboardPage` | `handoff` (`null`, `pending` or `joined` with a brief) · `tab` · `upcoming` / `past` |
| `SupportTeamPage` | read-only roster with a product filter |
| `ProductsPage` / `ProductDetailPage` | product `status`: ready / learning / failed, with `learningProgress`. `onSchedule` opens the manual-booking override. |
| `NewProductModal` | `learningStep`: 0 to 4 while learning, 5 when done, `null` before submit. Set by the server. · `learnError` |
| `PeoplePage`, `MemberModal`, `ClientModal` | tabs, search, product filter, field errors |
| `CalendarPage` | `view`: week / day / month · `rangeStart` · `demos` · `selectedDemoId` · `activity` (agent feed) · `now` |
| `ScheduleModal` | admin override for manual booking · `conflict` (clash message from the server) |
| `AnalyticsOverviewPage` / `CallsPage` / `CallDetailPage` | `kpis`, `last7Days`, `topics`, `feed` · `calls` · `call` |
| `NotFoundPage` | `onHome` |

**Escalation (meeting).** This is a server-driven union: `none → requested (step 0–3) → assigned → joined → handed-back`, or `requested → unavailable`. No component moves it forward on a timer. When no teammate is available, the client sees three options: `onEmailMe`, `onBookFollowUp` and `onContinueWithAi`.

## States covered

Every list or data page has five states: **loading** (skeleton), **empty**, **error with retry**, **long content** (55–60 rows, long names; tables have a sticky header and scroll inside), and **disabled / coming soon** (the Support calendar uses `ComingSoon`; buttons have disabled and loading states).

The meeting covers: connecting, reconnecting, failed; AI speaking, listening, thinking and silent; hold-to-talk and hands-free; teammate requested, assigned and joined; no teammate available; handed back to AI; audio blocked ("Click to enable audio"); screen paused or unavailable; full screen; demo ended.

Open `npm run dev` and pick any state, or go straight to `#/<state-id>`.

## Screenshots

`screenshots/desktop/` has 104 states at 1440 px wide, captured full page. `screenshots/mobile/` has 19 states at 390 px for the lobby, meeting, close, request and 404 pages.

The mobile shots are full-page captures. The meeting's control dock is `position: fixed`, so on a phone it sits at the bottom of the screen; in a full-page shot it can appear partway down. Screenshots were taken with reduced motion on, so animations are at their final frame.

## Accessibility

- Every interactive element has a visible `:focus-visible` ring and an accessible label.
- Modals trap focus. Select is an accessible listbox. There is a skip link.
- Hold-to-talk works with pointer, touch and the Space key. A quick tap locks hands-free mode.
- `prefers-reduced-motion` turns off the orb sprite animation, count-ups, bar and gauge animations, the hover lift and the intro.
- Text contrast is at least 4.5:1. The brand orange `#ea2804` and the green fail 4.5:1 for small text, so small text and white-on-colour buttons use `--mm-accent-strong` (#d42200, 5.2:1), `--mm-accent-text` (#c01f00, 6.1:1), `--mm-ok-strong` (#187245, 6.0:1) and `--mm-warn-text`. `--mm-text-faint` is decorative only.

## Fonts and licences

All fonts are self-hosted from `src/common/fonts` (latin subset). Each is under the **SIL Open Font License 1.1**, which permits self-hosting.

- Inter 400 and 600
- Bricolage Grotesque 600 and 700
- JetBrains Mono 400

No new libraries were added beyond the agreed stack. `@types/node` is a dev dependency, needed only for `vite.config.ts`.

## Not included, on purpose

- No role switcher, "view as" toggle or client-side permission logic. The shells only render navigation.
- No fake timers. The only internal timer is a UI-only one: the full-screen controls auto-hide after 3.2 s of inactivity.
- No real customer data, keys or passwords.
- No "See analytics" link on the prospect's close screen.

## Open questions

1. **Login** is skipped for now, as agreed.
2. **Support calendar** is shown as "coming soon". So is the Admin month view: `CalendarPage` renders a basic month grid, but please confirm whether it ships.
3. **`ScheduleModal`** is kept as an admin override; MetaMate normally books demos itself. Should it be limited to admins on the server?
4. **No teammate available.** The current options are "Email me the answer", "Book a call with the team" and "Keep going with MetaMate". Are these the right three?
5. **Agent product matching.** If the agent's confidence is low, should the request page ask the client to pick a product instead of auto-matching? There is no UI for that yet.
6. **Lobby orb eyes** followed the cursor in the prototype. The handover version keeps the face static: is cursor tracking wanted?
7. **Orb colours.** These live in the WebGL shader as `vec3` floats in `common/lib/orb-sprite.ts`, not in tokens. A canvas shader can't read CSS variables directly.
8. **Brand colours** were darkened for text contrast (see Accessibility). Please confirm with brand.
9. **Time formatting** uses `Intl` in the browser's locale and time zone. Should the app pass a fixed time zone?
