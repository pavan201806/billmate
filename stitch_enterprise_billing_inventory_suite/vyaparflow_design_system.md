---
name: "VyaparFlow — Enterprise Billing & Distribution"
description: "A light-mode, high-clarity enterprise SaaS design system for wholesale and retail supermarket billing, inventory, and collections."
---

## Overview

VyaparFlow is an enterprise-grade SaaS design system built for supermarket owners, wholesale distributors, and billing counter operators in India. The aesthetic is **Corporate / Modern** with **Minimalist** restraint: crisp white card surfaces, cool slate-tinted canvas backgrounds, subtle hairline borders, and disciplined indigo-blue accents that guide attention to primary actions and live financial metrics without visual noise.

Every surface is engineered for all-day operational legibility—high-contrast tabular numerals for `₹` currency, unambiguous status indicators for Paid, Partial, and Pending bills, and compact, scannable data tables that respect screen real estate on both 1366px counter terminals and 1920px back-office monitors.

## Colors

The palette pairs a crisp white and cool slate neutral foundation with an authoritative **Indigo 600** (`#4F46E5`) primary accent and a deep **Indigo 700** (`#3525CD`) interactive anchor. Semantic status colors are reserved strictly for payment states, stock alerts, and channel differentiation (Retail vs. Wholesale).

- **Primary & Primary Container:** Indigo accents reserved for active navigation states, primary CTAs ("+ New Bill"), and key trend highlights.
- **Surfaces:** Pure white (`#FFFFFF`) for elevated cards and tables resting on a cool off-white canvas (`#F8FAFC`) with subtle slate-gray borders (`#E2E8F0`).
- **Status & Channel Semantics:** Emerald for Paid/Healthy stock, Amber for Partial/Low stock, Rose for Pending/Out-of-stock, and Blue/Indigo for Retail vs. Wholesale comparisons.

```yaml
colors:
  success: "#059669"
  on-success: "#1C1C1C"
  success-container: "#ECFDF5"
  on-success-container: "#065F46"
  warning: "#D97706"
  on-warning: "#2A2A2A"
  warning-container: "#FFFBEB"
  on-warning-container: "#92400E"
  info: "#2563EB"
  on-info: "#FFFFFF"
  info-container: "#EFF6FF"
  on-info-container: "#1E40AF"
  light:
    primary: "#3525CD"
    on-primary: "#FFFFFF"
    primary-container: "#4F46E5"
    on-primary-container: "#FFFFFF"
    primary-tint: "#EEF2FF"
    on-primary-tint: "#312E81"
    secondary: "#475569"
    on-secondary: "#FFFFFF"
    secondary-container: "#F1F5F9"
    on-secondary-container: "#1E293B"
    tertiary: "#0284C7"
    on-tertiary: "#131313"
    tertiary-container: "#E0F2FE"
    on-tertiary-container: "#075985"
    error: "#DC2626"
    on-error: "#FFFFFF"
    error-container: "#FEF2F2"
    on-error-container: "#991B1B"
    background: "#F8FAFC"
    on-background: "#0F172A"
    surface: "#FFFFFF"
    surface-dim: "#F1F5F9"
    surface-bright: "#FFFFFF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F8FAFC"
    surface-container: "#F1F5F9"
    surface-container-high: "#E2E8F0"
    surface-container-highest: "#CBD5E1"
    on-surface: "#0F172A"
    surface-variant: "#F1F5F9"
    on-surface-variant: "#475569"
    outline: "#64748B"
    outline-variant: "#E2E8F0"
    inverse-surface: "#0F172A"
    inverse-on-surface: "#F8FAFC"
    inverse-primary: "#A5B4FC"
  dark:
    primary: "#A5B4FC"
    on-primary: "#1E1B4B"
    primary-container: "#4F46E5"
    on-primary-container: "#FFFFFF"
    primary-tint: "#312E81"
    on-primary-tint: "#E0E7FF"
    secondary: "#94A3B8"
    on-secondary: "#0F172A"
    secondary-container: "#1E293B"
    on-secondary-container: "#E2E8F0"
    tertiary: "#38BDF8"
    on-tertiary: "#082F49"
    tertiary-container: "#075985"
    on-tertiary-container: "#E0F2FE"
    error: "#F87171"
    on-error: "#450A0A"
    error-container: "#7F1D1D"
    on-error-container: "#FEE2E2"
    background: "#0F172A"
    on-background: "#F8FAFC"
    surface: "#1E293B"
    surface-dim: "#0F172A"
    surface-bright: "#334155"
    surface-container-lowest: "#0F172A"
    surface-container-low: "#1E293B"
    surface-container: "#1E293B"
    surface-container-high: "#334155"
    surface-container-highest: "#475569"
    on-surface: "#F8FAFC"
    surface-variant: "#334155"
    on-surface-variant: "#CBD5E1"
    outline: "#94A3B8"
    outline-variant: "#334155"
    inverse-surface: "#F8FAFC"
    inverse-on-surface: "#0F172A"
    inverse-primary: "#4F46E5"
```

## Typography

**Inter** serves as both the headline and body typeface, chosen for its crisp x-height, neutral enterprise authority, and native `tabular-nums` support for aligned ₹ currency columns. **Geist Mono** is paired for invoice numbers, SKU codes, and GSTIN identifiers.

```yaml
typography:
  display-md:
    fontFamily: "Inter"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 42px
    letterSpacing: -0.75px
  display-md-mobile:
    fontFamily: "Inter"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Inter"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: -0.4px
  headline-md:
    fontFamily: "Inter"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.25px
  headline-sm:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.15px
  title-md:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.3px
  mono-sm:
    fontFamily: "Geist Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

The application uses a **Desktop-First App Shell** optimized for `1366px` and `1920px` viewports, with a collapsible `248px` left sidebar and a `64px` top utility header. Main dashboard content flows inside a responsive 12-column CSS Grid with `20px` (`gutter-lg`) gaps on desktop and `16px` (`gutter-md`) gaps on tablet/mobile. On viewports below `1024px`, the sidebar collapses behind a drawer toggle and multi-column KPI and chart grids stack cleanly to 2 or 1 columns.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 20px
  gutter-xl: 24px
  section: 28px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy is established primarily through **surface contrast** (white `#FFFFFF` cards against `#F8FAFC` canvas) and **hairline 1px borders** (`outline-variant: #E2E8F0`), paired with ultra-soft ambient shadows (`0 1px 2px rgba(15, 23, 42, 0.04)`) on primary cards. Heavy drop shadows, glassmorphism blurs, and decorative gradients are strictly avoided so dense financial tables remain effortless to scan.

## Shapes

Cards, data tables, and navigation pills use restrained, consistent corner radii: `8px` (`DEFAULT`) for buttons, inputs, and sidebar items; `12px` (`md`) for dashboard cards and chart panels; `6px` (`sm`) for compact badges and table action chips; and `9999px` (`full`) for status pills and avatars.

```yaml
rounded:
  sm: 6px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

Motion is crisp and functional—never decorative. Hover and focus transitions on navigation links, table rows, and buttons settle in `120ms`, while mobile sidebar drawers and dropdown menus enter with a decelerating `200ms` curve. Respect `prefers-reduced-motion` and animate only `opacity`, `transform`, and color properties.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Direct, operational, and trustworthy—written for busy store managers and billing staff.
- **Capitalisation:** Sentence case for headings, descriptions, and empty states; Title Case for navigation items, KPI labels, and table column headers.
- **Numbers & Currency:** All monetary figures use the Indian Rupee symbol `₹` with Indian numbering commas (e.g., `₹1,48,250`, `₹42,800`) and `tabular-nums`. Dates follow `DD MMM YYYY` (e.g., `28 Dec 2026`).
- **Action Labels:** Verb-led and specific (`New Bill`, `Record Payment`, `Export Report`, `Restock`).
- **Status Terminology:** Strictly use `Paid`, `Partial`, and `Pending` for billing statuses, and `Low Stock` / `Out of Stock` for inventory alerts.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Searchbar** → `@components/searchbar.html` — `searchbar-standard`, `searchbar-with-suggestions`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
