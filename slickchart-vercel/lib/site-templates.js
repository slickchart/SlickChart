// The looks a provider can pick for her public page (2026-12-15, Ashley: "I would love to have like
// 15 design templates they can choose from").
//
// One page, many looks: every template is the SAME sections and markup, styled by these values. That
// is deliberate. A template can never lose her menu, her Book button or her photos, a fix lands on all
// fifteen at once, and the app can draw a true preview of each from this one list.
//
// Fonts are the ones already self-hosted in assets/fonts (no Google connection from her page).
// `accent` is the template's own button colour; when she ticks "use my brand colour" her primary
// brand colour replaces it (lib/site-page.js makes it readable either way).

export const FONT_FILES = {
  'Cormorant Garamond': 'cormorant-garamond-latin-5d618c462b.woff2',
  'DM Sans': 'dm-sans-latin-468d56b6b2.woff2',
  'Figtree': 'figtree-latin-a3c10d16c2.woff2',
  'Fraunces': 'fraunces-latin-175f6e93d5.woff2',
  'Inter': 'inter-latin-1dc044f482.woff2',
  'Newsreader': 'newsreader-latin-662a6e2a1a.woff2',
  'IBM Plex Mono': 'ibm-plex-mono-latin-117e8850f8.woff2'
};

// hero: cover (her cover photo full width, words over it) | split (photo beside the words) |
//       centered (logo and name in the middle, no big photo needed) | minimal (left-aligned words)
// menu: list (name ...... price) | cards
// radius: corner rounding in px.  caps: headings in small capitals.
// 2026-12-17 board review: accents deepened so white button text reads at 4.5:1; Sand Dune (nearly
// Linen) became Champagne; Modern Mono lost the monospace heading (read as tech, not beauty); My Brand
// no longer defaults to SlickChart's own teal. Ids never change: a saved page keeps its look.
export const TEMPLATES = [
  { id: 'linen',      name: 'Linen',        bg: '#f7f1ea', surface: '#ffffff', ink: '#2b2420', muted: '#7a6b5f', line: '#e6dacd', accent: '#936c51', head: 'Cormorant Garamond', body: 'DM Sans',  hero: 'cover',    menu: 'list',  radius: 4,  caps: false, dark: false },
  { id: 'botanical',  name: 'Botanical',    bg: '#eef2ea', surface: '#ffffff', ink: '#22301f', muted: '#5f6f5a', line: '#d5dfcf', accent: '#5b7a4f', head: 'Fraunces',           body: 'DM Sans',  hero: 'split',    menu: 'cards', radius: 14, caps: false, dark: false },
  { id: 'blush',      name: 'Blush',        bg: '#fbefef', surface: '#ffffff', ink: '#3a2428', muted: '#816267', line: '#f0d6d9', accent: '#a75e6b', head: 'Cormorant Garamond', body: 'Figtree',  hero: 'centered', menu: 'list',  radius: 18, caps: false, dark: false },
  { id: 'noir',       name: 'Noir',         bg: '#111111', surface: '#1c1c1c', ink: '#f4f1ec', muted: '#a8a29a', line: '#2e2e2e', accent: '#e9e2d6', head: 'Cormorant Garamond', body: 'Inter',    hero: 'cover',    menu: 'list',  radius: 0,  caps: true,  dark: true },
  { id: 'clinic',     name: 'Clean Clinic', bg: '#ffffff', surface: '#f5f8f8', ink: '#16222a', muted: '#5d6b73', line: '#e3eaec', accent: '#1d827b', head: 'Inter',              body: 'Inter',    hero: 'minimal',  menu: 'cards', radius: 10, caps: false, dark: false },
  { id: 'sand',       name: 'Champagne',    bg: '#fbf8f2', surface: '#ffffff', ink: '#2e2a24', muted: '#6f6456', line: '#ece4d6', accent: '#8f7140', head: 'Cormorant Garamond',         body: 'Figtree',  hero: 'split',    menu: 'list',  radius: 8,  caps: true, dark: false },
  { id: 'editorial',  name: 'Editorial',    bg: '#fdfcfa', surface: '#fdfcfa', ink: '#121212', muted: '#5c5c5c', line: '#1a1a1a', accent: '#121212', head: 'Newsreader',         body: 'Inter',    hero: 'minimal',  menu: 'list',  radius: 0,  caps: true,  dark: false },
  { id: 'velvet',     name: 'Velvet',       bg: '#2a1a2e', surface: '#36233b', ink: '#f6ecf4', muted: '#c3abc0', line: '#4a3350', accent: '#d9a5c9', head: 'Fraunces',           body: 'DM Sans',  hero: 'cover',    menu: 'cards', radius: 16, caps: false, dark: true },
  { id: 'ocean',      name: 'Ocean Calm',   bg: '#eef5f8', surface: '#ffffff', ink: '#1b2f3a', muted: '#5a7381', line: '#d3e3ea', accent: '#3c7c9b', head: 'DM Sans',            body: 'DM Sans',  hero: 'centered', menu: 'cards', radius: 16, caps: false, dark: false },
  { id: 'terracotta', name: 'Terracotta',   bg: '#f6e9e0', surface: '#fff8f3', ink: '#3a221a', muted: '#86604f', line: '#ead2c3', accent: '#b15d3d', head: 'Fraunces',           body: 'Figtree',  hero: 'split',    menu: 'list',  radius: 12, caps: false, dark: false },
  { id: 'mono',       name: 'Modern Minimal',  bg: '#f2f2f0', surface: '#ffffff', ink: '#1d1d1d', muted: '#5f5f5f', line: '#dcdcd8', accent: '#1d1d1d', head: 'Inter',      body: 'Inter',    hero: 'minimal',  menu: 'cards', radius: 2,  caps: true,  dark: false },
  { id: 'gold',       name: 'Gold Luxe',    bg: '#0f0e0c', surface: '#1a1815', ink: '#f3ead7', muted: '#b5a88c', line: '#3a3328', accent: '#c9a45c', head: 'Cormorant Garamond', body: 'Figtree',  hero: 'centered', menu: 'list',  radius: 2,  caps: true,  dark: true },
  { id: 'mint',       name: 'Fresh Mint',   bg: '#eaf7f3', surface: '#ffffff', ink: '#13332c', muted: '#4f7068', line: '#cdebe2', accent: '#14806d', head: 'Fraunces',           body: 'Figtree',  hero: 'centered', menu: 'cards', radius: 20, caps: false, dark: false },
  { id: 'lavender',   name: 'Lavender Haze',bg: '#f3f0fa', surface: '#ffffff', ink: '#2a2540', muted: '#6c6589', line: '#e0daf0', accent: '#7767bc', head: 'Fraunces',            body: 'DM Sans',  hero: 'split',    menu: 'cards', radius: 20, caps: false, dark: false },
  { id: 'brand',      name: 'My Brand',     bg: '#faf8f6', surface: '#ffffff', ink: '#1f1c1a', muted: '#6b635c', line: '#e8e2dc', accent: '#3b3632', head: 'Figtree',            body: 'Figtree',  hero: 'cover',    menu: 'cards', radius: 14, caps: false, dark: false, brand: true }
];

export const DEFAULT_TEMPLATE = 'linen';
export function templateById(id) { return TEMPLATES.find(t => t.id === id) || TEMPLATES.find(t => t.id === DEFAULT_TEMPLATE); }
