import { dimmingClassesChanged, outermostElements } from '../dom-utils';
import { IS_WINNOWER_HOST } from './host';
import { isRecentlyScrolling } from './tooltip-controller';

export function isElementOrAncestorDimmed(
  el: HTMLElement | null,
  cache: Map<HTMLElement, boolean>,
  includeSearchHidden = false
): boolean {
  if (!el || el === document.body) return false;
  const cached = cache.get(el);
  if (cached !== undefined) return cached;

  let dimmed = includeSearchHidden && el.classList.contains('search-hidden');
  if (!dimmed) {
    const style = window.getComputedStyle(el);
    const opacity = parseFloat(style.opacity || '1');
    const filter = style.filter || '';
    dimmed = opacity < 0.9 || filter.includes('opacity') || filter.includes('grayscale');
  }

  if (!dimmed && el.parentElement) {
    dimmed = isElementOrAncestorDimmed(el.parentElement, cache, includeSearchHidden);
  }

  cache.set(el, dimmed);
  return dimmed;
}

function getItemContainer(badge: HTMLElement): HTMLElement | null {
  const parent = badge.parentElement;
  if (!parent) return null;

  // Case A: The parent itself is the item container
  if (parent.hasAttribute('data-aegis-item-hash')) {
    return parent;
  }

  // Case B: The item container is a sibling inside the parent (e.g. parent is .item-drag-container)
  const siblingContainer = parent.querySelector('[data-aegis-item-hash]');
  if (siblingContainer) {
    return siblingContainer as HTMLElement;
  }

  // Case C: The item container is an ancestor of parent
  const ancestorContainer = parent.closest('[data-aegis-item-hash]');
  if (ancestorContainer) {
    return ancestorContainer as HTMLElement;
  }

  return null;
}

export function updateBadgesOpacity(roots: Iterable<HTMLElement> = [document.body]) {
  const badges = new Set<HTMLElement>();
  for (const root of outermostElements(roots)) {
    root.querySelectorAll<HTMLElement>('.aegis-badge').forEach(badge => badges.add(badge));
  }
  const cache = new Map<HTMLElement, boolean>();
  const updates: [HTMLElement, boolean][] = [];

  const checkSingleElementDimmed = (el: HTMLElement): boolean => {
    const cached = cache.get(el);
    if (cached !== undefined) return cached;

    const style = window.getComputedStyle(el);
    const opacity = parseFloat(style.opacity || '1');
    const filter = style.filter || '';
    const dimmed = opacity < 0.9 || filter.includes('opacity') || filter.includes('grayscale');

    cache.set(el, dimmed);
    return dimmed;
  };

  badges.forEach((badge) => {
    const parent = badge.parentElement;
    if (!parent) return;

    // 1. Check parent and walk up to document.body (detect parent card dimming)
    // Caches and short-circuits to avoid layout thrashing across multiple badges
    let isDimmed = isElementOrAncestorDimmed(parent, cache, false);

    // 2. Find the item container and check its direct children
    if (!isDimmed) {
      const container = getItemContainer(badge);
      if (container) {
        // A. Check container itself
        if (checkSingleElementDimmed(container)) {
          isDimmed = true;
        }

        // B. Check direct children of the container (e.g. the .item wrapper)
        if (!isDimmed) {
          const children = container.children;
          for (let i = 0; i < children.length; i++) {
            const child = children[i] as HTMLElement;
            if (child.classList.contains('aegis-badge')) continue;
            if (checkSingleElementDimmed(child)) {
              isDimmed = true;
              break;
            }
          }
        }
      }
    }

    if (badge.dataset.aegisDimmed !== (isDimmed ? '1' : '0')) updates.push([badge, isDimmed]);
  });

  // Finish all style reads before writing, so one badge cannot force a recalc for the next.
  for (const [badge, isDimmed] of updates) {
    const newState = isDimmed ? '1' : '0';
    badge.dataset.aegisDimmed = newState;
    if (isDimmed) {
      badge.style.setProperty('opacity', '0.25', 'important');
      badge.style.setProperty('filter', 'grayscale(0.8)', 'important');
    } else {
      badge.style.removeProperty('opacity');
      badge.style.removeProperty('filter');
    }
  }
}

// Keep badge opacity in sync with React state updates — event-driven, not polled.
// DIM dims items by mutating class/style attributes, so watch for those changes
// near annotated items and recompute once per frame when they occur.
let opacityUpdateScheduled = false;
const opacityUpdateRoots = new Set<HTMLElement>();
let onAfterOpacityFlushHook: () => void = () => {};

function flushPendingOpacity() {
  if (!opacityUpdateRoots.size || isRecentlyScrolling()) return;
  updateBadgesOpacity(opacityUpdateRoots);
  opacityUpdateRoots.clear();
  onAfterOpacityFlushHook();
}

export function scheduleOpacityUpdate(roots: Iterable<HTMLElement> = [document.body]) {
  if (IS_WINNOWER_HOST) return; // DIM-only: mirrors DIM's search-fade
  for (const root of roots) opacityUpdateRoots.add(root);
  if (opacityUpdateScheduled) return;
  opacityUpdateScheduled = true;
  const tryRun = () => {
    // Defer while the page is actively scrolling: the badge dim state is not
    // perceivable mid-scroll, and running the getComputedStyle walk over every
    // badge each frame is expensive (13%+ of main thread in Firefox profiles).
    if (isRecentlyScrolling()) {
      setTimeout(() => requestAnimationFrame(tryRun), 150);
      return;
    }
    opacityUpdateScheduled = false;
    flushPendingOpacity();
  };
  requestAnimationFrame(tryRun);
}

// Height animation updates get a trailing check, while search-fade changes
// keep their normal frame scheduling. Compare declarations without forcing layout.
const previousDimmingStyle = document.createElement('div').style;

function isHeightOnlyChange(target: HTMLElement, oldValue: string | null): 'none' | 'height' | 'other' {
  const currentAttr = target.getAttribute('style') ?? '';
  const oldAttr = oldValue ?? '';
  if (currentAttr === oldAttr) return 'none';

  previousDimmingStyle.cssText = oldAttr;
  const currentStyle = target.style;

  // Fast-path: 1 property on each side, both 'height'
  if (
    previousDimmingStyle.length === 1 &&
    currentStyle.length === 1 &&
    previousDimmingStyle[0] === 'height' &&
    currentStyle[0] === 'height'
  ) {
    return 'height';
  }

  let heightChanged = false;

  // Check all properties in previousDimmingStyle
  for (let j = 0; j < previousDimmingStyle.length; j++) {
    const prop = previousDimmingStyle[j];
    if (prop === '--aegis-glow-color' || prop === '--aegis-glow-image') continue;
    if (
      previousDimmingStyle.getPropertyValue(prop) !== currentStyle.getPropertyValue(prop) ||
      previousDimmingStyle.getPropertyPriority(prop) !== currentStyle.getPropertyPriority(prop)
    ) {
      if (prop !== 'height' && prop !== 'max-height' && prop !== 'min-height') return 'other';
      heightChanged = true;
    }
  }

  // Check any newly added properties in currentStyle
  for (let j = 0; j < currentStyle.length; j++) {
    const prop = currentStyle[j];
    if (prop === '--aegis-glow-color' || prop === '--aegis-glow-image') continue;
    if (previousDimmingStyle.getPropertyValue(prop) !== currentStyle.getPropertyValue(prop)) {
      if (prop !== 'height' && prop !== 'max-height' && prop !== 'min-height') return 'other';
      heightChanged = true;
    }
  }

  return heightChanged ? 'height' : 'none';
}

let heightQuietTimer: ReturnType<typeof setTimeout> | undefined;
let heightDeadlineTimer: ReturnType<typeof setTimeout> | undefined;

function flushHeightDimmingCheck() {
  clearTimeout(heightQuietTimer);
  clearTimeout(heightDeadlineTimer);
  heightQuietTimer = undefined;
  heightDeadlineTimer = undefined;
  scheduleOpacityUpdate();
}

function scheduleHeightDimmingCheck() {
  clearTimeout(heightQuietTimer);
  heightQuietTimer = setTimeout(flushHeightDimmingCheck, 120);
  // Keep checking occasionally if something changes height continuously.
  heightDeadlineTimer ??= setTimeout(flushHeightDimmingCheck, 1000);
}

const dimmingObserver = new MutationObserver((mutations) => {
  let heightChanged = false;
  const immediateRoots = new Set<HTMLElement>();
  const seenClasses = new Set<HTMLElement>();
  const seenStyles = new Set<HTMLElement>();

  for (let i = 0; i < mutations.length; i++) {
    const target = mutations[i].target as HTMLElement;
    // Ignore our own badge style writes
    if (target.classList?.contains('aegis-badge')) continue;
    const seen = mutations[i].attributeName === 'class' ? seenClasses : seenStyles;
    if (seen.has(target)) continue;
    seen.add(target);

    // Our body scroll flag changes hover effects, not search opacity. Skip it before
    // descendant queries, otherwise each scroll burst queues a whole-vault dimming scan.
    if (mutations[i].attributeName === 'class' && target === document.body &&
      !dimmingClassesChanged(mutations[i].oldValue, target.classList, true)) continue;

    // Check element relevance FIRST before any CSS parsing
    const item = target.closest<HTMLElement>('[data-aegis-item-hash]');
    if (!item && !target.querySelector('.aegis-badge')) continue;

    // Relevant class changes still require a check, including changes on ancestors.
    if (mutations[i].attributeName === 'class') {
      if (target !== document.body && !dimmingClassesChanged(mutations[i].oldValue, target.classList)) continue;
      immediateRoots.add(item || target);
      continue;
    }

    // The first old value and current style cover all changes in this delivery.
    const change = isHeightOnlyChange(target, mutations[i].oldValue);
    if (change === 'none') continue;
    if (change === 'height') {
      heightChanged = true;
    } else {
      immediateRoots.add(item || target);
      continue;
    }
  }

  if (immediateRoots.size) scheduleOpacityUpdate(immediateRoots);
  if (heightChanged) {
    scheduleHeightDimmingCheck();
  }
});

export function startDimmingObserver(callbacks: { onAfterOpacityFlush: () => void }) {
  onAfterOpacityFlushHook = callbacks.onAfterOpacityFlush;
  // Observes class/style mutations body-wide - a perf tax on Winnower, where
  // Tailwind class strings churn constantly - for DIM-only search-fade dimming.
  if (IS_WINNOWER_HOST) return;
  if (!document.body) {
    document.addEventListener('DOMContentLoaded', () => startDimmingObserver(callbacks), { once: true });
    return;
  }
  dimmingObserver.observe(document.body, {
    attributes: true,
    attributeFilter: ['class', 'style'],
    attributeOldValue: true,
    subtree: true,
  });
  const onFadeFinished = (event: TransitionEvent) => {
    if (event.propertyName !== 'opacity' && event.propertyName !== 'filter') return;
    const target = event.target;
    if (!(target instanceof HTMLElement) || target.closest('.aegis-badge')) return;
    if (target.closest('[data-aegis-item-hash]') || target.querySelector('.aegis-badge')) {
      scheduleOpacityUpdate([target.closest<HTMLElement>('[data-aegis-item-hash]') || target]);
    }
  };
  document.body.addEventListener('transitionend', onFadeFinished);
  document.body.addEventListener('transitioncancel', onFadeFinished);
}
