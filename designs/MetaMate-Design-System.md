# MetaMate — Visual Design System

> **Current palette (Dec 11, 2026).** Supersedes the earlier blue/purple direction in §6 below. Built on a warm cream "Replicate-style" base with one orange-red accent. Every screen (Admin, Prospect lobby and live call, Teammate, Analytics) uses only these tokens.
>
> **§§7–15 below are a literal extraction from the prototype's compiled CSS** (`MetaMate_prototype_V1.1.html`), cross-checked against computed styles in a running copy of the file — not just read from source. Hand §§7–15 to developers as-is; it's copy-pasteable.
>
> **Verification pass (Dec 11):** every colour token, both fonts' weights, and the primary/secondary button, chip, segmented control, input, card, all five status-pill variants, table, modal/overlay, toast, and the AI orb's shadow were checked against `getComputedStyle()` on the actually-rendered app (not just the source CSS) — including driving real keyboard `Tab` focus to test focus states, not just simulating clicks. One real error turned up and is fixed below: inputs do **not** share the buttons' outline focus style — see §14. Everything else matched exactly.

## 1. Colour tokens

### Accent (MetaMate orange-red)
| Token | Hex | Use |
|---|---|---|
| `--accent` | **#EA2804** | Primary accent: buttons, active states, links, focus, MetaMate badges, the Atlas HR tile, the logo tile |
| `--accent-600` | #C01F00 | Accent text on light tints (pills, numbers), button hover |
| `--accent-700` | #A81C00 | Pressed / deep accent |
| `--accent-900` | #7A1800 | Deepest shade (gradient ends, text on peach) |
| `--accent-400` | #FF6A3D | Bright: live dots, recording dot, MetaMate timeline colour |
| `--accent-300` | #FF8A4C | Light: gradient starts, stars, hovers |
| `--accent-200` | #FFB27A | Soft highlight: waveforms, glows |
| `--accent-100` | #FFD2B5 | Peach: gauge ticks start, dot-matrix tiles |
| `--accent-50` | #FFF3EA | Tint backgrounds (banners, chips, hover rows) |

### Neutrals (warm)
| Token | Hex | Use |
|---|---|---|
| `--ink` | #202020 | Primary text, dark buttons, dark tiles, video stage |
| `--soft` | #3A3A3A | Secondary text |
| `--mut` | #646464 | Muted text, nav labels |
| `--faint` | #B4ADA3 | Placeholders, offline dots, disabled icons |
| `--parch` | #F9F7F3 | Page canvas (cream) |
| `--pearl` | #F3F0E8 | Secondary surfaces, control buttons |
| `--line` | #ECE7DD | Tracks, empty rings, hover fills |
| `--sand` | #E5E1D8 | Dividers on cream |
| `--hair` | rgba(32,32,32,.12) | Borders |
| Surface | #FFFFFF | Cards |

### Status (meaning, never decoration)
| Token | Hex | Meaning |
|---|---|---|
| `--ok` | #1F8A55 | Done / follow-up / answered (tint rgba(31,138,85,.1)) |
| `--ok-live` | #34C27A | Live / available dots |
| `--warn` | #B25000 | Confusion / needs fixing (tint rgba(178,80,0,.1)) |
| `--warn-dot` | #F0A020 | Busy status dot |
| `--bad` | #B42318 | Destructive only: Leave call, Delete, invalid email |

### Colour roles
- **Orange = MetaMate (AI).** The orb, "MetaMate leading", MetaMate's transcript lines and timeline segments.
- **Ink = people.** Teammate handoffs, human-assisted segments, teammate transcript lines.
- **Green = done, amber = fix, red = destructive.**
- **Avatars (people)** use warm gradients only: ink, sand, amber, green, clay and taupe. There is no orange (reserved for AI) and no blue or purple.
- **Product tile tones:** ink #202020, bone #EFEBE3, orange #EA2804 and gray #B9B4AB, with line-art in the theme colour.

## 2. Logo
- **Mark:** a single-stroke, handwritten-style "M" with rounded caps (supplied by Sri, traced to vector).
- **App icon / header / favicon:** a white mark on an **#EA2804** rounded square (radius 18/64). This mirrors how the logo was supplied: white on a solid colour.
- **Mark only:** the stroke in #EA2804 on light backgrounds.
- **Files:** `MetaMate logo - app icon.svg` and `MetaMate logo - mark.svg`.

## 3. Type
Bricolage Grotesque 600/700 (display), Inter 400/600 (UI), JetBrains Mono 400 (meta, timestamps). Exact scale in §8.

## 4. Shape and motion
Pill buttons and chips, cards with a 16–22px radius. Hovers lift by 2px with a neutral shadow (no coloured glows). Analytics uses staggered rise-in, count-up numbers, a glossy gauge and growing bars. All motion is skipped under `prefers-reduced-motion`.

## 5. MetaMate's face
A WebGL orange orb with white eyes that follow the cursor and react to events. The orb represents the AI inside the product; the logo is the brand.

---

## 6. Original Pinterest direction (historical)
Source: Sri's Pinterest board ["24 hour hackathon"](https://in.pinterest.com/srivatsan920/24-hour-hackathon/). It proposed dark surfaces and a blue→purple→orange moving gradient. We kept the ideas (a sphere for MetaMate's face, a glowing ring for the speaker, a designed escalation moment, a calm analytics screen), but moved to the warm cream base and single orange-red accent above.

---

## 7. Design tokens — paste-ready CSS

This is the prototype's actual, final `:root` block (later declarations in the cascade win; this is the one that's live):

```css
:root{
  /* accent */
  --accent:#ea2804; --accent-600:#c01f00; --accent-700:#a81c00; --accent-900:#7a1800;
  --accent-400:#ff6a3d; --accent-300:#ff8a4c; --accent-200:#ffb27a; --accent-100:#ffd2b5; --accent-50:#fff3ea;
  --ab:rgba(234,40,4,.09);

  /* neutrals */
  --ink:#202020; --soft:#3a3a3a; --mut:#646464; --faint:#b4ada3;
  --parch:#f9f7f3; --pearl:#f3f0e8; --line:#ece7dd; --sand:#e5e1d8; --hair:rgba(32,32,32,.12); --tile:#202020;

  /* status */
  --ok:#1f8a55; --okb:rgba(31,138,85,.1); --ok-live:#34c27a;
  --warn:#b25000; --wb:rgba(178,80,0,.1); --warn-dot:#f0a020;
  --bad:#b42318;

  /* type */
  --disp:"Bricolage Grotesque","Inter",system-ui,sans-serif;
  --font:"Inter","Geist",system-ui,-apple-system,"Segoe UI",sans-serif;
  --mono:"JetBrains Mono",ui-monospace,monospace;
}
```

Base element reset actually in use:

```css
*{box-sizing:border-box;margin:0}
html,body,#root{height:100%}
body{
  font-family:var(--font);
  font-size:17px; line-height:1.47; letter-spacing:-.374px;
  color:var(--ink); background:var(--parch);
  -webkit-font-smoothing:antialiased;
}
button{font:inherit;letter-spacing:inherit;color:inherit;cursor:pointer;border:0;background:none}
input,select,textarea{font:inherit;letter-spacing:inherit;color:inherit}
html{overflow-y:auto; scrollbar-gutter:stable;} /* reserve scrollbar gutter so pages never shift */
```

**Fonts:** three families, all self-hosted (`@font-face` with embedded `data:font/woff2;base64,…` — no external/CDN font requests), confirmed loaded at runtime (`document.fonts`: Inter 400, Inter 600, Bricolage Grotesque 600, Bricolage Grotesque 700, JetBrains Mono 400 — five faces, matching the five `@font-face` blocks in source). For the real build, host these as static woff2 files instead of inlining base64: **Bricolage Grotesque** (600/700, display only), **Inter** (400/600, everything else), **JetBrains Mono** (400, timestamps/meta/transcript codes).

## 8. Typography scale

| Class | Font | Size | Weight | Line-height | Letter-spacing | Use |
|---|---|---|---|---|---|---|
| `.h1` | Bricolage Grotesque | 48px | 700 | 1 (≈50px) | -1px | Page titles ("Products", "People", lobby headline) |
| `.h2` | Bricolage Grotesque | 30px | 600 | 1.2 | -.5px | Section headers |
| `.h3` | Bricolage Grotesque | 22px | 600 | 1.2 | -.4px | Card/modal titles, "Handoff brief" |
| `.ttl` | Bricolage Grotesque | 22px | 700 | — | -.5px | Sub-nav section label (e.g. "Admin", "Teammate") |
| `.brand` | Bricolage Grotesque | 18px | 700 | — | -.4px | "MetaMate" wordmark in the top nav |
| `.t17s` | Inter | 17px | 600 | 1.24 | — | Emphasized body ("Hi Priya", card titles) |
| Body (default) | Inter | 17px | 400 | 1.47 | -.374px | Paragraph text |
| `.cap` | Inter | 14px | 400 | 1.43 | -.224px | Captions, secondary row text |
| `.fine` | Inter | 12px | 400 | 1.33 | -.12px | Fine print, timestamps |
| `.mut` | (colour only, inherits size) | — | — | — | — | Apply `color:var(--mut)` over any of the above |
| `.soft` | (colour only) | — | — | — | — | Apply `color:var(--soft)` |
| JetBrains Mono | — | 12–14px | 400 | — | — | Timecodes (`0:05`), transcript message codes, IDs |

Nav bars use Inter at smaller sizes: global nav 14px/400 (600 when active), section nav (`.snav`) buttons 14px/400 (600 + bottom-border when active).

## 9. Spacing & radius scale

**Spacing** — the prototype only ever uses these pixel values for `padding`/`gap`/`margin` (treat as the spacing scale; snap to the nearest):
```
2  3  4  5  6  7  8  9  10  11  12  14  15  16  18  20  22  24  26  28  32  40  48  64
```
In practice almost everything resolves to the **4/8-based subset**: `4, 6, 8, 12, 16, 20, 24, 32, 48, 64`. Page content container: `max-width:1080px; padding:48px 24px 96px`.

**Radius scale:**
| Value | Use |
|---|---|
| 8–12px | Inputs, small tiles, dark "pill-ish" buttons, mock-product screens |
| 14–16px | Message bubbles, cards (compact) |
| 18–22px | Cards (standard), modal sheets |
| 999px | Everything pill-shaped: primary/secondary buttons, chips, segmented controls, status pills, avatars' container, toast |

## 10. Shadows / elevation

No colour-tinted "pretty" shadows on static UI — shadows are either neutral (ink-based) or used meaningfully (focus rings, live/speaking glow). Reference values actually used:

| Token (informal name) | Value | Use |
|---|---|---|
| `shadow-card` | `0 1px 2px rgba(32,32,32,.04), 0 8px 20px rgba(32,32,32,.05)` | Resting card |
| `shadow-card-hover` | `0 8px 24px rgba(32,32,32,.08)` | Card/tile hover (combine with a 2px lift) |
| `shadow-modal` | `0 18px 50px rgba(32,32,32,.18), 0 0 0 1px rgba(32,32,32,.08)` | Modal / sheet |
| `shadow-toast` | `0 10px 30px rgba(0,0,0,.25)` to `0 14px 40px rgba(0,0,0,.35)` | Toast, full-screen call dock/pill |
| `shadow-focus-button` | `outline:2px solid var(--accent-600); outline-offset:2px` (an outline, not a box-shadow) | Keyboard focus on buttons/chips only — confirmed by tabbing to a real button: renders exactly `outline:2px solid #C01F00` |
| `shadow-focus-input` | `border-color:var(--ink); box-shadow:0 0 0 3px rgba(234,40,4,.5)` (no outline) | Keyboard/click focus on inputs — a **different mechanism** from buttons, confirmed by testing; see §14 |
| `shadow-cta-accent` | `0 10px 30px rgba(234,40,4,.4)` | The big accent "Hold to talk" button only — the one deliberately colour-tinted shadow |
| `shadow-orb-ai` | `0 0 0 1.5px rgba(255,170,90,.7), 0 8px 30px rgba(255,90,31,.28)`, pulsing to `0 0 0 2px rgba(255,170,90,.9), 0 0 50px rgba(255,90,31,.55)` while speaking | MetaMate's orb — confirmed via computed style |
| `shadow-orb-human` | `0 0 0 1.5px rgba(0,0,0,.06), 0 8px 24px rgba(234,40,4,.22)` | Human avatar orb |

Transitions are short and consistent: `transform .12s` (button press, scale .95–.97), `background .15s`, `opacity/transform .25–.3s cubic-bezier(.2,.8,.2,1)` for panel/dock reveal. All wrapped in `@media (prefers-reduced-motion:reduce){ … :none }`.

## 11. Core components (verified against the rendered app)

**Button — primary (`.btn`)**
`background:var(--accent); color:#fff; border-radius:999px; padding:12px 24px; font:600 16px Inter; transition:transform .12s`. Active: `scale(.95)`. Small variant `.btn.sm`: `padding:9px 18px; font-size:14px`. Disabled: `background:var(--sand); color:var(--mut)`. Confirmed via computed style on a real button in the Admin → Products flow.

**Button — secondary (`.ghost`)**
`border:1px solid var(--ink); color:var(--ink); background:#fff; border-radius:999px; font:600 16px; padding:11px 23px`. Same `.sm` sizing pattern as primary. Confirmed via the Teammate screen's "Change status" button.

**Button — dark (`.dark`)**
`background:var(--ink); color:#fff; border-radius:8px; padding:8px 15px; font-size:14px` — used for compact inline actions.

**Destructive**
Any button needing a destructive state uses `color:var(--bad)` (text) or `background:var(--bad)` (filled, e.g. the in-call "Leave" control) — never the accent colour for destructive actions.

**Link (`.link`)**
`color:var(--accent); font-size:14px`.

**Chip (`.chip`)** — toggle-style choice (e.g. time slots)
Default: `border:1px solid var(--hair); background:#fff; border-radius:999px; padding:8–10px 14–16px; font-weight:600`. Selected (`.on`): `border:1px solid var(--ink); box-shadow:inset 0 0 0 1px var(--ink)`.

**Segmented control (`.seg`)** — tab-style switch (e.g. Team/Clients, Upcoming/Past/Calendar)
Track: `background:var(--pearl); border:1px solid var(--hair); border-radius:999px; padding:4px`. Active segment: `background:var(--ink); color:#fff; border-radius:999px; font:600 13px; padding:7px 18px`. Confirmed exactly via computed style on the People → Team/Clients segmented control.

**Input (`.inp`)**
`border:1px solid var(--hair); background:#fff; border-radius:999px; padding:12px 16–20px; font-size:14–16px`. **Focus is a border-colour + box-shadow ring, not an outline** — see §14 for the confirmed, tested detail (this corrects an earlier draft of this doc, which wrongly said inputs use the same outline as buttons).

**Field (`.field`)** — label + control wrapper
`display:flex; flex-direction:column; gap:6px` — label above, input/control below.

**Card (`.card`)**
`background:#fff; border:1px solid var(--hair); border-radius:16px; padding:22px`. Nested column variant `.card.col` adds `gap:14px` between stacked rows.

**Status pill (`.pill`)** — the reusable availability/status/outcome badge
Base: `display:inline-flex; gap:6px; border-radius:999px; padding:4px 12px; font:600 12px`. Variants (all five confirmed via computed style on real rendered pills — the Team roster's Available/In a meeting/Offline rows and Analytics' outcome tags):
| Variant | Background | Text/dot colour | Meaning |
|---|---|---|---|
| `.pill.ok` | `var(--ok)` (filled) | white | Available / done / answered |
| `.pill.warn` | `rgba(178,80,0,.12)` | `var(--warn)` | Busy / confusion flag |
| `.pill.off` | `rgba(0,0,0,.06)` | `var(--mut)` | Offline |
| `.pill.blue` | `rgba(234,40,4,.1)` | `#C01F00` | Neutral/info (outcome tags in Analytics) |
| `.pill.bad` | `rgba(180,35,24,.1)` | `var(--bad)` | Error |

The `Status` component maps availability → pill directly: `available → pill.ok "Available"`, `busy → pill.warn "In a meeting"`, `offline → pill.off "Offline"`.

**Table (`.tbl`)**
Plain `border-collapse:collapse`, rows separated by `var(--hair)`, no zebra striping, no cell shadows — all visual weight carried by the avatar + two-line name/meta pattern in the first column.

**Avatar / Orb (`.orb`)**
Circular, `border-radius:50%`. Two kinds:
- `.orb.ai` — radial gradient `#FFD2B5 → #FF8A4C → #FF6A3D → #1A0F08`, soft accent-tinted ring shadow; pulses + scales 1.04 while `.speaking`. Shadow value confirmed exactly via computed style.
- `.orb.human` — radial gradient `#FFF3EA → #EA2804 → #A81C00`, accent ring shadow; same speaking-pulse treatment.
No photographic avatars — every person is this gradient orb with initials or a face glyph, consistent across Admin tables, Teammate, and the live call.

**Modal / sheet (`.overlay` + `.sheet`)**
Overlay: `position:fixed; inset:0; background:rgba(0,0,0,.55); backdrop-filter:blur(10px)`. Sheet: `background:#fff; border-radius:22px; padding:28–32px; width:440px` (form variant stretches/left-aligns content). Elevation = `shadow-modal` above. Confirmed via computed style on the "New product" modal.

**Toast (`.toast`)**
`position:fixed; bottom:24px; left:50%; translateX(-50%); background:var(--ink); color:#fff; border-radius:999px; padding:12px 20px; font-size:14px` — bottom-center, auto-dismiss. Confirmed by actually triggering one (creating a product fires "Atlas HR ready. Add your team and clients next.").

**Navigation**
- Global nav `.gnav`: 60px tall, `background:var(--parch)`, 1px `var(--hair)` bottom border, Inter 14px; active tab is a dark pill (`background:var(--ink); color:#fff; border-radius:999px`).
- Section nav `.snav`: 52px tall, sticky under the global nav, `backdrop-filter:blur(20px)`, tabs are plain text with a 2px bottom border when active (`border-color:var(--ink); font-weight:600`), content capped at `max(24px, (100% − 980px)/2)` side padding.

## 12. Icons
Line icons throughout (lucide-style, ~14–20px, `stroke-width` default). Set observed in use: `settings-2, video, users, chart-column, package, calendar-days, plus, pencil, chevron-right, arrow-up-right, arrow-right, arrow-left, check, x, sparkles, loader, image, list, hand, message-square, minimize-2, phone-off, mic, mic-off, rotate-ccw, star`. Keep to this single icon family for any new screens rather than mixing styles.

## 13. Breakpoints
Desktop-first; the prototype only adapts the **full-screen live call** layout below:
- `max-width:1100px` — hide secondary stat pill in full-screen call.
- `max-width:1000px` / `max-width:900px` — tighten call-stage layout.
- `max-width:700px` — collapse full-screen call dock/controls to compact/icon-only.

There's no responsive handling for the Admin/Teammate/Analytics screens yet (desktop-only today) — flag this if the real build needs phone/tablet support for Support or Admin.

## 14. Motion & accessibility
- All non-essential animation (orb shimmer, panel slide-ins, count-up numbers, pulsing dots) is wrapped in `@media (prefers-reduced-motion: reduce)` and disabled outright.
- **Two distinct focus treatments — confirmed by driving real keyboard focus through the running app, not just reading the CSS:**
  - **Buttons and chips** (`.btn`, `.ghost`, `.chip`): a visible **outline**, `2px solid var(--accent-600)` with `outline-offset:2px`. Verified: tabbing to the "Create product" button renders exactly `outline: 2px solid #C01F00; outline-offset: 2px`.
  - **Inputs** (`.inp`) do **not** get that outline — they get `outline:none` plus a **ring drawn as `box-shadow`** instead, with an ink-coloured border: `border-color:var(--ink); box-shadow:0 0 0 3px rgba(234,40,4,.5)`. (There's also a subtler `rgba(32,32,32,.08)` ink-tinted ring variant defined in source for `:focus-visible` specifically, vs. a brighter accent-tinted one for plain `:focus` — in practice the accent-tinted ring is what showed up under keyboard navigation in testing.) Don't reuse the button's `outline` pattern for input components — it's a different mechanism.
- Status is never colour-only: every status pill also carries a text label ("Available", "In a meeting", "Offline"), not just a coloured dot.

## 15. What's *not* token-driven yet (flag for dev)
A few one-off hex values and gradients appear inline rather than as tokens (the product-tile line-art tones, the full-screen call dock's dark translucent surfaces `rgba(22,20,19,.78-.86)`, and the orb's gradient stops). These are intentionally bespoke (MetaMate's "face" and the product tiles are meant to feel hand-drawn, not systemized) — don't try to force them into the token table above; treat them as named one-offs in code (`ORB_AI_GRADIENT`, `CALL_DOCK_SURFACE`, etc.) instead.
