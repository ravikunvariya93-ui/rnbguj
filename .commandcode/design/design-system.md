# Design system — Panchayat R&B

**Register:** product (internal government tender-management dashboard).

## Direction

Light blue glassmorphism across the app; the Deposit Refund surface is a flat settlement ledger. Mood: precise, calm, institutional, scannable. The ledger removes nested panels, badge clutter, and duplicate date chips in favor of a two-zone masthead, neutral hairline dividers, right-aligned tabular figures, and token-driven controls. It is not emerald, silver, gradient-filled, pill-heavy, or card-in-card.

## Color system (light blue glassmorphism, OKLCH)

All tokens live in `app/globals.css` (`:root` and `@theme inline`). Tailwind's `emerald-*` utilities are remapped to the light-blue accent scale and `slate-*`/`gray-*` to blue-tinted neutrals so every component consumes the same tokens.

| Role | Token | Value |
|---|---|---|
| Canvas | `--background` | `oklch(1 0 0)` |
| Text | `--foreground` | `oklch(0.23 0.03 255)` |
| Primary action | `--brand` / `--color-emerald-600` | `oklch(0.54 0.16 252)` |
| Primary hover | `--brand-dark` / `--color-emerald-700` | `oklch(0.45 0.15 252)` |
| White glass card | `--glass-bg` | `oklch(1 0 0 / 0.88)` |
| Strong white glass surface | `--glass-bg-strong` | `oklch(1 0 0 / 0.94)` |
| Glass border | `--glass-border` | `oklch(0.84 0.035 240 / 0.85)` |
| Glass blur | `--glass-blur` | `16px` |
| Glass shadow | `--glass-shadow` | `0 8px 28px -12px oklch(0.62 0.08 245 / 0.22), inset 0 1px 0 oklch(0.92 0.05 235 / 0.95)` |
| Light-blue button | `--button-bg` | `oklch(0.84 0.09 240)` |
| Button hover | `--button-bg-hover` | `oklch(0.78 0.11 242)` |
| Button text | `--button-fg` | `oklch(0.24 0.06 255)` |
| Button border | `--button-border` | `oklch(0.72 0.11 240)` |
| Table label/header cell | `--table-label-bg` | `oklch(0.978 0.005 245)` |
| Table border | `--table-border` | `oklch(0.91 0.01 245)` |
| Ledger row hover | `--refund-row-hover` | `oklch(0.972 0.014 240)` |
| Ledger input | `--refund-field-bg` | `oklch(1 0 0 / 0.96)` |
| Ledger derived input | `--refund-field-readonly-bg` | `oklch(0.978 0.008 240)` |
| Ledger input border | `--refund-field-border` | `var(--table-border)` |
| Package tab track | `--table-label-bg` | `oklch(0.978 0.005 245)` |
| Package tab hover | `--tab-hover` | `var(--refund-row-hover)` |
| Package tab active surface | `--tab-active-bg` | `var(--glass-bg-strong)` |
| Package tab active text | `--tab-text-active` | `var(--color-emerald-900)` |
| Package tab indicator | `--tab-indicator` | `var(--brand)` |

Accent scale: `--color-emerald-50` `oklch(0.99 0.008 240)` → `950` `oklch(0.22 0.06 256)`. Neutral scale: `--color-slate-50` `oklch(0.978 0.008 240)` → `950` `oklch(0.15 0.018 258)`; `gray-*` aliases `slate-*`.

Light-only strategy. White canvas, white sidebar, and white glass cards with a light-blue border highlight and shadow. Glass surfaces use `backdrop-filter: blur(var(--glass-blur)) saturate(140%)`; form controls and table cells stay solid for readability. Light blue is reserved for accents, primary buttons, and highlights, not broad cell fills. Print reset removes glass shadows and backdrop filters.

## Typography

- UI font: `--font-sans` = `var(--font-work-sans), ui-sans-serif, system-ui, sans-serif` (Work Sans via `next/font`).
- Mono: `--font-mono` = `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`, used for identifiers and tabular figures.

**Not yet tokenized:** font sizes, weights, and line heights remain Tailwind utility literals or `.refund-ledger__*` CSS literals (`0.6875rem` to `0.9375rem`).

## Spacing scale

| Step | Token | Value |
|---|---|---|
| 1 | `--refund-space-1` | `0.25rem` |
| 2 | `--refund-space-2` | `0.5rem` |
| 4 | `--refund-space-4` | `1rem` |
| 6 | `--refund-space-6` | `1.5rem` |

**Not yet tokenized:** cell padding (`0.5rem 0.75rem`), inline gaps (`0.375rem`), and control min-height (`1.75rem`) in `.refund-ledger__*` rules; app-wide Tailwind spacing utilities.

## Component tokens

- Card radius `--refund-radius-card` `1rem`; control radius `--refund-radius-control` `0.5rem` on inputs, selects, action buttons, and form buttons.
- Package lifecycle tabs (`.pkg-tabs`): `--tab-radius` `0.5rem` rail, `--table-label-bg` track, active `--tab-active-bg` with `--glass-shadow`, 2px `--tab-indicator` underline sliding via `transform` only, roving `tabIndex` with arrow/Home/End keys.
- Ledger surface uses `--glass-bg`, `--glass-border`, `--glass-blur`, `--glass-shadow`, with a `--table-label-bg` header row and `--table-border` hairlines instead of nested panels.
- Focus ring: `2px solid var(--brand)` with `2px` offset on `:focus-visible` (`1px` offset on ledger inputs).
- Mobile (<640px): ledger table reflows into label-over-value rows using `data-label`; no horizontal scroll.

## Button system

- Primary (`.refund-ledger__btn--primary`, `.refund-ledger__action--add`, and `bg-emerald-600` buttons): `--button-bg`, `--button-bg-hover`, `--button-fg`, `--button-border`.
- Quiet (`.refund-ledger__btn--quiet`), edit (`.refund-ledger__action--edit`), print (`.refund-ledger__action--print`): transparent surface, `--color-slate-600` or `--brand-dark` text, hover `--refund-row-hover`.
- Disabled primary: `opacity: 0.55`, `cursor: not-allowed`.

## Motion

- `150ms ease` color transitions on ledger rows and actions.
- Package tabs: `--tab-motion` `220ms cubic-bezier(0.22, 1, 0.36, 1)` for the sliding `transform` indicator, `--tab-enter` `180ms cubic-bezier(0.22, 1, 0.36, 1)` for the panel fade/rise (`pkgTabEnter`).
- `@media (prefers-reduced-motion: reduce)` collapses animation and transition durations to `0.01ms` app-wide and disables tab motion.

**Not yet tokenized:** the `150ms` duration literal.

## Anti-references

Emerald green, silver card surfaces, flat opaque white cards, indigo-violet gradients, dark mode by inversion, nested cards, pill-everything, uppercase eyebrow labels, emoji in UI copy, and solid grey or light-blue table label fills.
