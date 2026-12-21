---
name: NBA Prediction — scouting workspace
description: Original sports analytics interface for evaluating NBA careers and pre-NBA development.
---

# NBA Prediction design system

Reference: [VoltAgent/awesome-design-md](https://github.com/VoltAgent/awesome-design-md), particularly the collection's guidance on visual hierarchy, semantic color, component states, responsive grids and typography. The [Nike analysis](https://getdesign.md/nike/design-md) informs the athletic emphasis; the [Linear analysis](https://getdesign.md/linear.app/design-md) informs restrained dashboard density. This is an original interface, not a reproduction of either brand.

## 1. Visual theme
A focused scouting desk: warm graphite surfaces, warm white text, burnt-orange highlights, strong editorial headings and compact, readable data. Let real NBA headshots and player statistics carry the visual weight. Avoid decorative badges, gradients, fake charts, redundant text and sports branding that implies affiliation.

## 2. Color system

| Token | Hex | Role |
|---|---|---|
| Canvas | #101113 | Global backdrop |
| Panel | #181a1e | Main cards and sidebar |
| Raised | #202327 | Controls, hover, data tiles |
| Line | #33373d | Hairline separators |
| Text | #f4f2ed | Primary text |
| Muted | #adb0b6 | Secondary labels |
| Accent | #ffab68 | Focus, active selection and links |
| Accent tint | #332820 | Selected surface |
| Success | #8ad7ac | Supported source evidence |
| Warning | #f0c37d | Source conflicts / review |

Use the standard system sans-serif stack; never depend on proprietary fonts. Accent is reserved for navigation state, focus and useful actions. Success and warning convey evidence status, never merely decoration.

## 3. Typography
- Main page heading: 34–44px, 750 weight, tight tracking.
- Player name: 28–38px, 750 weight, tight tracking.
- Section headings: 18px, 650–700 weight.
- Body and controls: 14–15px.
- Labels and metadata: 12–13px; normal sentence case.
- Statistics: tabular numerals, 13px; preserve existing precision and units.

## 4. Components
- Header: compact original wordmark and clear workspace purpose.
- Search/season: labeled fields, 44px minimum target height, visible focus ring. No placeholder-only labeling.
- Player list: compact rows, bordered panel, count derived from data; selected row accent strip and tint. Keep keyboard interaction and readable contrast.
- Player profile: actual headshot, initials fallback on error, status and bio fields. Do not infer missing information.
- Stats: horizontal scroll when necessary, sticky season column, clear active tabs, right-aligned numerical values. Keep traditional, shooting and advanced metrics.
- Development: responsive biography grid, chronological timeline, source statuses below values; source details remain expandable.
- Errors and loading: meaningful text, no misleading success or fabricated data.

## 5. Layout and spacing
Use 4px base increments; 8/12/16/24/32px recurring gaps. Main max width 1440px. Desktop sidebar 280–320px and flexible profile. Controls and navigation are integral to the working interface. Favor clean borders over heavy shadows. Standard radius 10px; panels 14px. Do not hide any existing functionality.

## 6. Responsive behavior
At 900px and below, use a one-column layout and a bounded player list. At 600px, stack fields and keep two-column bio tiles where possible. Tables can scroll horizontally without causing page overflow. Support keyboard navigation and reduced motion. No mobile-only loss of data.

## 7. Data and implementation guardrails
- Maintain all existing API routes, backend logic, MongoDB records and profile verification semantics.
- Never invent player statistics, career information, predictions, team status, or verification.
- Keep original precision in storage; use the existing display formatter.
- Style only the MERN frontend through `mern/scouting.css`; retain legacy shared stylesheet and existing components.
- Preserve profile fields, all three statistic tabs, the complete development timeline and source evidence.
- Use consistent labels, native accessible controls, focus states and text contrast.
- Follow this file for future UI work; update it when design tokens change.

## 8. Agent prompt
"Use DESIGN.md to extend the NBA scouting workspace. Preserve existing data flows, semantics, and responsive behavior. Use real player records and prioritize clarity over decorative UI."
