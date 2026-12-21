import { gradeValue as getGradeValue } from '../grading';
import { applyGradeColors, applyGradeGlow } from '../grade-colors';
import { createItemQueue } from '../item-queue';
import { t } from '../i18n';
import { applyBadgePresentation, badgeCategory } from '../badge-presentation';
import { releaseFooterSize, updateFooterSize } from '../footer-sizing';
import { ScoringResult } from '../types';
import { getGradeLetterFromDisplay } from './grade-format';
import { IS_WINNOWER_HOST } from './host';
import { contentState, weaponDataMap, winnowerPinBoundBadges } from './state';
import { getPinnedRow, pinTooltipFor, unpinTooltip } from './tooltip-controller';

const badgeTemplates = new Map<string, HTMLDivElement>();
const renderedBadges = new WeakMap<HTMLDivElement, HTMLDivElement>();
// Store the final display grade, including armor and dual grades. Cosmetic
// changes must not invalidate scoring caches or rebuild item details.
const badgeResults = new WeakMap<HTMLElement, ScoringResult>();

let badgePresentationQueue: ReturnType<typeof createItemQueue> | null = null;
let badgePresentationTimer: ReturnType<typeof setTimeout> | undefined;
let onRenderResultsHook: () => void = () => {};

export function initBadgePresentationQueue(callbacks: {
  onBatchDone: (items: HTMLElement[]) => void;
  onRenderResults: () => void;
}) {
  onRenderResultsHook = callbacks.onRenderResults;
  badgePresentationQueue = createItemQueue(item => {
    const result = badgeResults.get(item);
    if (result) injectBadge(item, result);
  }, callbacks.onBatchDone);
}

export function scheduleBadgePresentation() {
  // Discard unfinished work as soon as a newer choice arrives. Each slice
  // reads the current settings; no previous selection is captured in a job.
  badgePresentationQueue?.clear();
  clearTimeout(badgePresentationTimer);
  badgePresentationTimer = setTimeout(() => {
    document.querySelectorAll<HTMLElement>('[data-aegis-item-hash]').forEach(item => {
      if (badgeResults.has(item)) badgePresentationQueue?.add(item);
    });
    const explorer = document.querySelector('.aegis-explorer-panel');
    if (explorer && explorer.classList.contains('open')) onRenderResultsHook();
  }, 100);
}

function getBadgeTemplate(result: ScoringResult, styleKey: string): HTMLDivElement {
  const key = JSON.stringify([
    result.grade, result.isOmniRoll, result.isPerfect5of5, result.upgradeAvailable,
    contentState.aegisBadgePosition, contentState.aegisBadgeStyle, styleKey, contentState.aegisFadeHover, contentState.aegisUpgradeStyle,
  ]);
  const template = badgeTemplates.get(key);
  if (template) return template;
  const badge = document.createElement('div');
  if (!IS_WINNOWER_HOST) badge.dataset.aegisDimmed = '0';
  badge.className = 'aegis-badge';

  // Set grade class and text (normalizing S+ / A- etc. to the first letter class)
  const gradeStr = result.grade || '';
  const isSplit = gradeStr.includes('|');
  const isDual = !isSplit && gradeStr.includes('➔');
  const isArmor = !isSplit && gradeStr.includes('/');
  const isTwoTier = !isSplit && !isArmor && (gradeStr.length > 2 || (gradeStr.length === 2 && !gradeStr.endsWith('+') && !gradeStr.endsWith('-')));

  let baseLetter = '';
  if (isSplit) {
    const parts = gradeStr.split('|').map(s => s.trim());
    const valPvE = getGradeValue(parts[0]);
    const valPvP = getGradeValue(parts[1]);
    const betterRating = valPvE >= valPvP ? parts[0] : parts[1];
    baseLetter = betterRating.replace(/[^a-z]/gi, '').charAt(0).toLowerCase() || 'n';
  } else if (isArmor) {
    const parts = gradeStr.split('/');
    const val2 = getGradeValue(parts[0]);
    const val4 = getGradeValue(parts[1]);
    const betterRating = val2 >= val4 ? parts[0] : parts[1];
    baseLetter = betterRating.toLowerCase().trim();
    if (baseLetter.endsWith('+') || baseLetter.endsWith('-')) {
      baseLetter = baseLetter.slice(0, -1);
    }
  } else if (isDual) {
    const parts = gradeStr.split('➔');
    const potPart = parts[1] || parts[0];
    baseLetter = potPart.toLowerCase().trim().charAt(0);
  } else {
    // If it's a 2-tier grade (e.g. BS+ or SF), base color class on the actual roll matching grade (the last letter/symbol part)
    baseLetter = isTwoTier
      ? gradeStr.substring(1).charAt(0).toLowerCase()
      : (gradeStr ? gradeStr.charAt(0).toLowerCase() : '');
  }

  badge.classList.add(`aegis-badge-${baseLetter}`);

  // Position class
  const posKey = (contentState.aegisBadgePosition || 'bottom-left').replace('bottom-left', 'bl').replace('top-left', 'tl').replace('top-right', 'tr').replace('bottom-right', 'br');
  badge.classList.add(`aegis-pos-${posKey}`);

  // Style class
  badge.classList.add(`aegis-style-${styleKey}`);

  // Fade on hover
  if (contentState.aegisFadeHover && styleKey !== 'footer') {
    badge.classList.add('aegis-hover-fade');
  }

  if (!isSplit && (isTwoTier || isArmor || isDual || result.isOmniRoll || result.isPerfect5of5)) {
    badge.classList.add('aegis-badge-wide');
  }
  if (isSplit) {
    badge.classList.add('aegis-badge-split');
    const [pveStr, pvpStr] = gradeStr.split('|').map(s => s.trim());
    const pveLetter = getGradeLetterFromDisplay(pveStr);
    const pvpLetter = getGradeLetterFromDisplay(pvpStr);
    const isPveTrans = pveStr.includes('➔') || pveStr.includes('→');
    const isPvpTrans = pvpStr.includes('➔') || pvpStr.includes('→');

    badge.innerHTML = `
      <div class="aegis-split-inner">
        <span class="aegis-split-half aegis-split-left aegis-badge-${pveLetter}${isPveTrans ? ' aegis-split-transition' : ''}">${pveStr}</span>
        <span class="aegis-split-half aegis-split-right aegis-badge-${pvpLetter}${isPvpTrans ? ' aegis-split-transition' : ''}">${pvpStr}</span>
      </div>
    `;
  } else if (isDual) {
    badge.classList.add('aegis-badge-dual');
  }
  if (!isSplit) {
    if (result.isOmniRoll) {
      badge.classList.add('aegis-badge-omni');
      if (contentState.aegisBadgeStyle === 'classic') {
        badge.textContent = `✦ ${gradeStr}`;
      } else {
        badge.textContent = gradeStr;
      }
    } else if (result.isPerfect5of5 && !isDual && !isArmor) {
      badge.classList.add('aegis-badge-perfect');
      if (contentState.aegisBadgeStyle === 'classic') {
        badge.textContent = `★ ${gradeStr}`;
      } else {
        badge.textContent = gradeStr;
      }
    } else {
      badge.textContent = gradeStr;
    }
  }

  for (const label of isSplit ? badge.querySelectorAll('.aegis-split-half') : [badge]) {
    const text = document.createElement('span');
    text.className = 'aegis-grade-text';
    text.textContent = label.textContent;
    label.replaceChildren(text);
  }

  if (result.upgradeAvailable && contentState.aegisUpgradeStyle !== 'none') {
    const upgradeArrow = document.createElement('span');
    upgradeArrow.className = `aegis-badge-upgrade-arrow aegis-upgrade-${contentState.aegisUpgradeStyle}`;
    upgradeArrow.textContent = '▲';
    badge.appendChild(upgradeArrow);
  }

  if (badgeTemplates.size >= 128) badgeTemplates.delete(badgeTemplates.keys().next().value!);
  badgeTemplates.set(key, badge);
  return badge;
}

/**
 * Injects or updates the Aegis rank badge overlay inside a weapon tile.
 */
export function injectBadge(el: HTMLElement, result: ScoringResult) {
  // Never inject badges inside popup toolbars, tag controls, or stat rows.
  // DIM-only: on Winnower an ancestor class containing "sheet" would false-positive.
  if (!IS_WINNOWER_HOST &&
    el.closest('[class*="ItemPopup"], [class*="item-popup"], [class*="Sheet"], [class*="sheet"], .item-popup') &&
    !el.matches('[id^="item-"], [class*="StoreItem"], [class*="InventoryItem"], [class*="ItemTile"], [class*="item-tile"], .item-tile, .item')) {
    removeBadge(el);
    return;
  }

  // Deduplicate: Find root item container to ensure EXACTLY 1 badge per item tile in DIM Stable and Beta
  const itemContainer = (el.closest('[data-aegis-item-hash]') as HTMLElement) || el;
  badgeResults.set(itemContainer, result);
  let badgeTarget: HTMLElement | null;
  const visibility = contentState.aegisBadgeVisibility[badgeCategory(itemContainer)];
  if (visibility === 'off') {
    removeBadge(el, true);
    return;
  }

  let effectiveResult = result;
  if (contentState.aegisMode === 'both' && contentState.aegisBadgeActivityMode !== 'follow' && !result.grade?.includes('/')) {
    const data = weaponDataMap.get(itemContainer);
    const chosenGrade = contentState.aegisBadgeActivityMode === 'pve' ? result.pveGrade : result.pvpGrade;
    const chosenSub = contentState.aegisBadgeActivityMode === 'pve' ? data?.pveResult : data?.pvpResult;
    if (!chosenGrade || chosenGrade === '—') {
      removeBadge(el, true);
      return;
    }
    effectiveResult = {
      ...result,
      grade: chosenGrade,
      upgradeAvailable: !!chosenSub?.upgradeAvailable,
      isPerfect5of5: !!chosenSub?.isPerfect5of5,
      isOmniRoll: !!chosenSub?.isOmniRoll,
      customGrading: !!chosenSub?.customGrading,
    };
  }

  if (IS_WINNOWER_HOST) {
    // Without a slot there is no badge, and never the absolute-overlay
    // fallback (a <div> child of a React-managed <tr> is invalid table DOM).
    badgeTarget = itemContainer.querySelector<HTMLElement>('[data-aegis-badge-slot]');
    if (!badgeTarget) {
      removeBadge(el, true);
      return;
    }
  } else {
    badgeTarget = itemContainer.matches('.item, .item-tile')
      ? itemContainer
      : itemContainer.querySelector<HTMLElement>('.item, .item-tile') || itemContainer.querySelector<HTMLElement>('[class*="StoreItem"], [class*="InventoryItem"], [class*="ItemTile"]');
    if (!badgeTarget) {
      badgeTarget = itemContainer;
    }
    // Only add relative positioning when static so positioned Compare/Beta tiles are not stacked.
    if (getComputedStyle(badgeTarget).position === 'static') {
      badgeTarget.style.setProperty('position', 'relative', 'important');
    }
  }

  // S-tier gold glow is DIM-only; Winnower styles its chip in its own CSS.
  if (!IS_WINNOWER_HOST) {
    applyGradeGlow(badgeTarget, effectiveResult.grade || '');
  }

  // Render off-document, then update the existing badge only where needed.
  const existingBadges = Array.from(itemContainer.querySelectorAll('.aegis-badge'));
  // Compare, Armory, vendors, and item pickers use the same DIM tile without a drag wrapper.
  // Keep the inline fallback for Winnower's name-cell slot and targets without DIM's tile layout.
  const styleKey = contentState.aegisBadgeStyle === 'footer' && (IS_WINNOWER_HOST || !badgeTarget.matches('.item')) ? 'notch' : contentState.aegisBadgeStyle;
  const template = getBadgeTemplate(effectiveResult, styleKey);
  const badge = (existingBadges[0] || template.cloneNode(true)) as HTMLDivElement;
  if (existingBadges.length) {
    if (badge.className !== template.className) badge.className = template.className;
    if (renderedBadges.get(badge) !== template || !badge.hasChildNodes()) {
      badge.replaceChildren(...Array.from(template.childNodes, child => child.cloneNode(true)));
      renderedBadges.set(badge, template);
    }
  } else {
    renderedBadges.set(badge, template);
  }
  applyGradeColors(badge);
  applyBadgePresentation(badge, visibility);
  badge.title = effectiveResult.customGrading ? t('customPerkGrading') : '';
  if (badge.parentElement !== badgeTarget) {
    badgeTarget.appendChild(badge);
  }
  updateFooterSize(badge, contentState.aegisGradeDisplayMode === 'dual');
  for (const duplicate of existingBadges.slice(1)) duplicate.remove();

  // Winnower: click the badge to pin its tooltip (hover-only tooltips can't
  // be moused into for reading long notes or the perk checklist).
  if (IS_WINNOWER_HOST && !winnowerPinBoundBadges.has(badge)) {
    winnowerPinBoundBadges.add(badge);
    badge.addEventListener('click', (e) => {
      e.stopPropagation();
      const pinnedRow = getPinnedRow();
      if (pinnedRow && pinnedRow === badge.closest('[data-aegis-item-hash]')) {
        unpinTooltip();
      } else {
        pinTooltipFor(badge);
      }
    });
  }
}

/**
 * Removes the Aegis badge overlay from a weapon tile if it exists.
 */
export function removeBadge(el: HTMLElement, keepResult = false) {
  const itemContainer = (el.closest('[data-aegis-item-hash]') as HTMLElement) || el;
  if (!keepResult) badgeResults.delete(itemContainer);
  itemContainer.classList.remove('aegis-gold-glow');
  const badgeTarget = itemContainer.querySelector('.item, .item-tile') || itemContainer.querySelector('[class*="StoreItem"], [class*="InventoryItem"], [class*="ItemTile"]');
  if (badgeTarget) {
    badgeTarget.classList.remove('aegis-gold-glow');
  }
  itemContainer.querySelectorAll<HTMLElement>('.aegis-badge').forEach(b => { releaseFooterSize(b); b.remove(); });
}
