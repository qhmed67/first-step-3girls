---
name: Monly landing
description: Calm Arabic RTL product page for a honey combo, cash on delivery.
status: active
colors:
  bg.canvas: "#faf7f0"
  bg.surface: "#ffffff"
  bg.subtle: "#f3eee3"
  border.subtle: "#e3ddcf"
  border.strong: "#d5cdb8"
  text.primary: "#26221a"
  text.secondary: "#5c5546"
  text.muted: "#746c5b"
  accent: "#7c4a03"
  accent.pressed: "#6d3f02"
  success.text: "#14532d"
  success.surface: "#e6f2e7"
  danger.text: "#9a1b1b"
  danger.surface: "#fbeae7"
typography:
  display:
    family: Cairo
    size: "clamp(28px, 4vw, 36px)"
    weight: 800
    lineHeight: 1.4
  title:
    family: Cairo
    size: 20px
    weight: 700
    lineHeight: 1.5
  body:
    family: Almarai
    size: 16px
    weight: 400
    lineHeight: 1.8
  caption:
    family: Almarai
    size: 13px
    weight: 400
    lineHeight: 1.7
rounded:
  input: 10px
  card: 20px
  pill: 999px
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  xxl: 32px
  section: 56px
---

# Overview

Thesis: real honey jars, then a calm order form. One focal object (the product photo), one primary action per region (order). Warm paper neutrals come from the honey photo itself; a single deep honey accent is rationed to the primary button, price and selected offer. No countdown, no highlights, no emoji chrome.

# Colors

Contrast computed by script (WCAG). Body text needs 4.5:1, large text and UI 3:1.

- text.primary on bg.canvas: 14.8:1 pass. On bg.surface: 15.8:1 pass.
- text.secondary on bg.surface: 7.4:1 pass. On bg.canvas: 6.9:1 pass.
- text.muted on bg.canvas: 4.9:1 pass (captions only).
- White on accent: 7.4:1 pass. White on accent.pressed: 8.9:1 pass.
- Accent on bg.canvas: 6.9:1 pass (price, selected states).
- success.text on success.surface: 7.9:1 pass.

# Typography

Cairo for headings, Almarai for body. Arabic line-height 1.8 for body. Fluid display with `clamp`. Prices and invoice numbers use `tabular-nums`. Latin brand run isolated with `dir="ltr"`. No letter-spacing in Arabic.

# Layout

Mobile first, single column; from 1024px the photo and buy column sit side by side, photo first in reading order. Content measure 1080px. Sections separated by space, not boxes. The order form is a surface card with a 1px border; nested radius: card 20px, inner controls 10px at 16px padding steps.

# Elevation

Flat by default: 1px `border.subtle`, surface steps for separation. Shadow only on the sticky mobile buy bar, layered and tinted, never pure black.

# Components

- Primary button: accent surface, white text, 52px tall, 10px radius. Hover darkens to accent.pressed, active `scale(.98)`, focus-visible 2px accent outline offset 2px.
- Offer choice: radio row on bg.surface, selected state = accent border plus dot plus `aria-checked`. Never color alone.
- Fields: label above input, input 52px, border.subtle, focus border accent. Placeholder is a hint, never the label.
- Invoice: quiet rows, total separated by a top border, numbers tabular.
- Success: success.surface panel, stroke check icon in success.text, order facts in text.
- Sticky buy bar (mobile only): surface, top border, price start, primary action end.

# Motion intent

One owner per property. Color and border transitions at 160ms. No entrance animation on first load, no loops. `prefers-reduced-motion` removes smooth scrolling and transitions.

# Voice

Quiet Egyptian Arabic. Facts only: contents, prices, shipping, delivery window, cash on delivery. No urgency claims, no invented testimonials or metrics.

# Do and Don't

- Do keep one accent element per region and real product photography.
- Do test RTL screenshots at 360px and 1280px.
- Don't use emoji as icons, gradient text, highlight banners or fake countdowns.
- Don't put status by color alone; pair color with text or icon.
