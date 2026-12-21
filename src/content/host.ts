// Winnower (winnower.garden) cooperates with this extension. It writes the
// data-aegis-* attributes itself (no main-world script there) and provides an
// inline [data-aegis-badge-slot] per weapon name. The <meta name="dim-aegis-host">
// tag identifies a localhost dev server of Winnower.
export const IS_WINNOWER_HOST =
  /(^|\.)winnower\.garden$/.test(location.hostname) ||
  document.querySelector('meta[name="dim-aegis-host"][content="winnower"]') !== null;

export const DIM_SEARCH_INPUT_SELECTOR = 'input[name="filter"], input[placeholder*="filter" i], input[type="search"]';

/** The name cell hosting a Winnower row's badge slot. */
export function winnowerNameCell(row: HTMLElement): HTMLElement | null {
  return (row.querySelector('[data-aegis-badge-slot]')?.closest('td') as HTMLElement | null) ?? null;
}
