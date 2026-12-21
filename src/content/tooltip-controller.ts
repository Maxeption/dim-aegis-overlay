import { hideTooltip, showTooltip } from '../tooltip';
import { IS_WINNOWER_HOST } from './host';
import { contentState, weaponDataMap } from './state';

export const TOOLTIP_HOVER_DELAY_MS = 100;
export const TOOLTIP_SCROLL_SUPPRESS_MS = 150;

let lastScrollTime = 0;
let scrollClassTimer: ReturnType<typeof setTimeout> | null = null;
let tooltipShowTimer: ReturnType<typeof setTimeout> | null = null;
let pinnedRow: HTMLElement | null = null;
let anchorCheckScheduled = false;
let scrollListenerBound = false;
let setupRegistryObserverHook: () => void = () => {};

export function setTooltipControllerDeps(deps: { setupRegistryObserver: () => void }) {
  setupRegistryObserverHook = deps.setupRegistryObserver;
}

export function getLastScrollTime(): number {
  return lastScrollTime;
}

export function isRecentlyScrolling(): boolean {
  return Date.now() - lastScrollTime < TOOLTIP_SCROLL_SUPPRESS_MS;
}

export function getPinnedRow(): HTMLElement | null {
  return pinnedRow;
}

export function hasActiveTooltipAnchor(): boolean {
  return !!(pinnedRow || contentState.hoveredElement);
}

export function clearHoverTimer() {
  if (tooltipShowTimer) {
    clearTimeout(tooltipShowTimer);
    tooltipShowTimer = null;
  }
}

export function clearHoverTooltip() {
  clearHoverTimer();
  contentState.hoveredElement = null;
  hideTooltip();
}

// Track page scrolling so we can suppress tooltip builds while tiles are
// flying past under the cursor. Building the full tooltip (DOMParser HTML
// parse + forced layout for positioning) on every tile that passes under the
// mouse during a scroll is a major source of scroll jank, especially in Firefox.
export function initScrollListener() {
  if (scrollListenerBound) return;
  scrollListenerBound = true;
  document.addEventListener(
    'scroll',
    () => {
      lastScrollTime = Date.now();
      // Winnower's virtualized rows can unmount mid-scroll without firing
      // mouseleave, which would leave the tooltip dangling.
      if (IS_WINNOWER_HOST) {
        clearHoverTimer();
        unpinTooltip();
        hideTooltip();
      }
      // Flag the document as "scrolling" so CSS can suppress hover transforms
      // on tiles passing under the cursor (each scale triggers a tile repaint)
      if (document.body && !document.body.classList.contains('aegis-scrolling')) {
        document.body.classList.add('aegis-scrolling');
      }
      if (scrollClassTimer) clearTimeout(scrollClassTimer);
      scrollClassTimer = setTimeout(() => {
        scrollClassTimer = null;
        document.body?.classList.remove('aegis-scrolling');
      }, 150);
    },
    { capture: true, passive: true }
  );
}

/**
 * Build and show the tooltip for an annotated element, positioned at `anchor`.
 * Returns false when the element has no displayable grade.
 */
export function showTooltipForElement(dataEl: HTMLElement, anchor: HTMLElement): boolean {
  const data = weaponDataMap.get(dataEl);
  if (!data || !data.result || !data.result.grade) return false;

  showTooltip(
    anchor,
    data.result,
    data.name,
    data.perksMap,
    data.activeHashes,
    contentState.scoringSource === 'lightgg',
    data.sheetWeapon,
    data.bestAlternative,
    data.isBestInClass,
    data.sheetPerks,
    contentState.perkNameToIcon,
    data.sheetArmor,
    data.equippedMasterwork,
    contentState.aegisMode as any,
    contentState.aegisPerkOrder,
    data.shoppingItem,
    data.shoppingAlt,
    {
      compactPerksMatrix: contentState.aegisCompactPerksMatrix,
      autoMaxHeight: contentState.aegisAutoMaxHeight,
      tooltipWidthMode: contentState.aegisTooltipWidthMode,
      tooltipWidth: contentState.aegisTooltipWidth,
      dualInfo: contentState.aegisMode === 'both' ? {
        sheetWeaponPvE: data.sheetWeaponPvE,
        sheetWeaponPvP: data.sheetWeaponPvP,
        sheetPerksPvE: data.sheetPerksPvE,
        sheetPerksPvP: data.sheetPerksPvP,
        pveResult: data.pveResult,
        pvpResult: data.pvpResult,
        bestAlternativePvE: data.bestAlternativePvE,
        bestAlternativePvP: data.bestAlternativePvP,
        isBestInClassPvE: data.isBestInClassPvE,
        isBestInClassPvP: data.isBestInClassPvP,
        shoppingItemPvE: data.shoppingItemPvE,
        shoppingAltPvE: data.shoppingAltPvE,
        shoppingItemPvP: data.shoppingItemPvP,
        shoppingAltPvP: data.shoppingAltPvP,
      } : undefined
    }
  );
  return true;
}

export function refreshHoveredTooltip() {
  if (!contentState.hoveredElement) return;
  const data = weaponDataMap.get(contentState.hoveredElement);
  if (data && data.result && data.result.grade) {
    showTooltip(
      contentState.hoveredElement,
      data.result,
      data.name,
      data.perksMap,
      data.activeHashes,
      contentState.scoringSource === 'lightgg',
      data.sheetWeapon,
      data.bestAlternative,
      data.isBestInClass,
      data.sheetPerks,
      contentState.perkNameToIcon,
      data.sheetArmor,
      data.equippedMasterwork,
      contentState.aegisMode as any,
      contentState.aegisPerkOrder,
      data.shoppingItem,
      data.shoppingAlt,
      {
        compactPerksMatrix: contentState.aegisCompactPerksMatrix,
        autoMaxHeight: contentState.aegisAutoMaxHeight,
        tooltipWidthMode: contentState.aegisTooltipWidthMode,
        tooltipWidth: contentState.aegisTooltipWidth,
        dualInfo: contentState.aegisMode === 'both' ? data.dualInfo : undefined,
      }
    );
  }
}

// Pinned tooltip (Winnower): clicking the grade badge or the weapon name
// keeps the tooltip open so it can be moused into and read; click-away,
// Escape, or scroll dismisses. Pinning tracks the ROW so both triggers
// cooperate: the badge toggles, the name cell (re)pins.
export function pinTooltipFor(trigger: HTMLElement) {
  const dataEl = trigger.closest('[data-aegis-item-hash]') as HTMLElement | null;
  if (!dataEl) return;
  const anchor = (trigger.closest('td') as HTMLElement | null) ?? dataEl;
  if (!showTooltipForElement(dataEl, anchor)) {
    unpinTooltip();
    return;
  }
  // The base tooltip has pointer-events:none (it is a hover ghost on DIM);
  // a pinned tooltip must accept the pointer so it can be read, scrolled,
  // and recognized by the click-away check.
  document.getElementById('aegis-tooltip')?.classList.add('aegis-tooltip-pinned');
  if (!pinnedRow) {
    document.addEventListener('pointerdown', handlePinDismissClick, true);
    document.addEventListener('keydown', handlePinDismissKey, true);
  }
  pinnedRow = dataEl;
}

export function unpinTooltip() {
  if (!pinnedRow) return;
  pinnedRow = null;
  document.getElementById('aegis-tooltip')?.classList.remove('aegis-tooltip-pinned');
  document.removeEventListener('pointerdown', handlePinDismissClick, true);
  document.removeEventListener('keydown', handlePinDismissKey, true);
  hideTooltip();
}

function handlePinDismissClick(e: Event) {
  const target = e.target as HTMLElement;
  // Clicks on the tooltip, a badge, or a graded name cell are pin
  // interactions owned by their own listeners, never dismissal.
  if (target.closest('#aegis-tooltip, .aegis-badge, [data-aegis-listeners]')) return;
  unpinTooltip();
}

// Capture-phase so it fires despite Winnower's name-cell click handler
// (which stops propagation to do its copy-item-id action; both actions run).
export function handleCellPinClick(e: Event) {
  if ((e.target as HTMLElement).closest('.aegis-badge')) return;
  pinTooltipFor(e.currentTarget as HTMLElement);
}

// Winnower rows can unmount without mouseleave for reasons other than
// scrolling (filter input, mode toggles), stranding a visible tooltip.
// Checked once per frame when nodes are removed while a tooltip is live.
export function scheduleTooltipAnchorCheck() {
  if (anchorCheckScheduled) return;
  anchorCheckScheduled = true;
  requestAnimationFrame(() => {
    anchorCheckScheduled = false;
    if (pinnedRow && !pinnedRow.isConnected) {
      unpinTooltip();
    }
    if (contentState.hoveredElement && !contentState.hoveredElement.isConnected) {
      clearHoverTimer();
      contentState.hoveredElement = null;
      if (!pinnedRow) hideTooltip();
    }
  });
}

function handlePinDismissKey(e: KeyboardEvent) {
  if (e.key === 'Escape') unpinTooltip();
}

export function handleMouseEnter(e: MouseEvent) {
  if (!contentState.aegisHoverEnabled) return;
  if (pinnedRow) return;

  const el = e.currentTarget as HTMLElement;
  // On Winnower listeners live on the name cell; the _aegis* data lives on the
  // annotated row. `el` stays the positioning anchor.
  const dataEl = el.hasAttribute('data-aegis-item-hash')
    ? el
    : ((el.closest('[data-aegis-item-hash]') as HTMLElement | null) ?? el);
  contentState.hoveredElement = el;

  // Ignore hover hits that happen mid-scroll (tile just passed under cursor)
  if (isRecentlyScrolling()) return;

  setupRegistryObserverHook();

  // Hover intent: only build the tooltip if the pointer actually settles
  clearHoverTimer();
  tooltipShowTimer = setTimeout(() => {
    tooltipShowTimer = null;
    if (contentState.hoveredElement !== el) return;
    showTooltipForElement(dataEl, el);
  }, TOOLTIP_HOVER_DELAY_MS);
}

/**
 * Handles hiding the tooltip when the mouse leaves a weapon tile.
 */
export function handleMouseLeave() {
  clearHoverTimer();
  contentState.hoveredElement = null;
  if (pinnedRow) return;
  hideTooltip();
}
