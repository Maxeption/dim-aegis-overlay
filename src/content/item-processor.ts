import { badgeCategory } from '../badge-presentation';
import { withoutTileReorders } from '../dom-utils';
import { gradeValue as getGradeValue } from '../grading';
import { getEnglishPerkNameFromHash, getEnglishWeaponNameFromHash } from '../hash-translator';
import { createItemQueue } from '../item-queue';
import { ScoringResult } from '../types';
import { injectArmoryEnhancements } from './armory';
import { findAegisArmorSet } from './armor-matching';
import { injectBadge, removeBadge } from './badges';
import { injectPopupSummary } from './details-card';
import { scheduleOpacityUpdate } from './dimming-sync';
import { formatRollDisplayGrade } from './grade-format';
import { IS_WINNOWER_HOST, winnowerNameCell } from './host';
import { cleanPerkName, cleanWeaponNameBase, normName } from './normalize';
import { evaluateAegisFiltering } from './search-widget';
import { evaluateWeapon } from './sheet-scoring';
import {
  contentState,
  getArmorLookupContext,
  getWeaponEvaluationContext,
  hoverBoundItems,
  inventoryEvaluations,
  ownedItemsMap,
  PlayerOwnedItemInfo,
  playerVaultInventory,
  weaponDataMap,
} from './state';
import {
  handleCellPinClick,
  handleMouseEnter,
  handleMouseLeave,
  hasActiveTooltipAnchor,
  scheduleTooltipAnchorCheck,
} from './tooltip-controller';
import { clearWeaponFallbackCache, resolveShoppingItem, weaponLookupName } from './weapon-lookup';

export interface ItemProcessorCallbacks {
  setupRegistryObserver: () => void;
  setupSearchFilterObserver: () => void;
  renderResults: () => void;
}

const ITEM_ATTRIBUTES = [
  'data-aegis-item-exotic',
  'data-aegis-item-hash',
  'data-aegis-item-name',
  'data-aegis-instance-id',
  'data-aegis-item-type',
  'data-aegis-perk-hashes',
  'data-aegis-perks-data',
  'data-aegis-active-perk-hashes',
  'data-aegis-masterwork',
  'data-aegis-weapon-possible-perks',
  'data-aegis-armor-perks',
  'data-aegis-armor-stats',
];

export function processElement(el: HTMLElement) {
  // If an ancestor is also annotated, this is a nested child element.
  // Skip it — the parent element handles badge injection for this item.
  // Do NOT call removeBadge here: the badge was injected INTO this element
  // by the parent's injectBadge() call, and removing it would destroy it.
  const parentWrapper = el.parentElement?.closest('[data-aegis-item-hash]');
  if (parentWrapper) {
    if (el.hasAttribute('data-aegis-listeners')) {
      el.removeEventListener('mouseenter', handleMouseEnter);
      el.removeEventListener('mouseleave', handleMouseLeave);
      hoverBoundItems.delete(el);
      el.removeAttribute('data-aegis-listeners');
    }
    return;
  }

  const itemHashStr = el.getAttribute('data-aegis-item-hash');
  const weaponName = el.getAttribute('data-aegis-item-name') || 'Unknown Weapon';
  const perkHashesStr = el.getAttribute('data-aegis-perk-hashes');
  const perksDataStr = el.getAttribute('data-aegis-perks-data');
  // Equipped masterwork stat (e.g. "Range", "Handling") — written by main-world-content.ts
  const equippedMasterwork = (el.getAttribute('data-aegis-masterwork') || '').trim().toLowerCase();

  if (itemHashStr && weaponName && weaponName !== 'Unknown Weapon') {
    const hash = parseInt(itemHashStr, 10);
    if (!isNaN(hash)) {
      const wNorm = weaponName.toLowerCase().trim();
      contentState.nameToHash[wNorm] = hash;
      const baseName = wNorm.replace(/\s*\([^)]+\)\s*$/, '').trim();
      contentState.nameToHash[baseName] = hash;
    }
  }

  const itemType = el.getAttribute('data-aegis-item-type') || 'weapon';

  if (itemType === 'armor') {
    if (!itemHashStr) return;
    try {
      const englishArmorName = itemHashStr
        ? (getEnglishPerkNameFromHash(parseInt(itemHashStr, 10)) || getEnglishWeaponNameFromHash(parseInt(itemHashStr, 10)))
        : null;
      const sheetArmor = findAegisArmorSet(englishArmorName || weaponName, getArmorLookupContext());
      let result: ScoringResult;

      if (sheetArmor) {
        result = {
          grade: `${sheetArmor.piece2Rating}/${sheetArmor.piece4Rating}`,
          matchPercentage: 100,
          matchedPerks: [],
          missingPerks: [],
          notes: `2-Piece: ${sheetArmor.piece2Name} - ${sheetArmor.piece2Desc}\n4-Piece: ${sheetArmor.piece4Name} - ${sheetArmor.piece4Desc}`,
          wishlistPerks: [],
          wishlistNotes: `Source: ${sheetArmor.source} (${sheetArmor.sourceType})`,
        };
      } else {
        result = {
          grade: null,
          matchPercentage: 0,
          matchedPerks: [],
          missingPerks: [],
          notes: '',
          wishlistPerks: [],
        };
      }

      const normAName = normName(weaponName);
      const armorSetName = sheetArmor ? normName(sheetArmor.setName) : '';
      const setShopping = armorSetName ? resolveShoppingItem(contentState.aegisShoppingDb, null, armorSetName) : null;
      const { item: shoppingItem, alt: shoppingAlt } = (setShopping && setShopping.item)
        ? setShopping
        : resolveShoppingItem(contentState.aegisShoppingDb, null, normAName, itemHashStr ? parseInt(itemHashStr, 10) : undefined);

      weaponDataMap.set(el, {
        result,
        name: weaponName,
        perksMap: {},
        sheetArmor: sheetArmor || null,
        shoppingItem,
        shoppingAlt,
      });

      if ((sheetArmor || shoppingItem || shoppingAlt) && !el.closest('[class*="Compare"], [class*="compare"]')) {
        const rating2Val = getGradeValue(sheetArmor?.piece2Rating || '');
        const rating4Val = getGradeValue(sheetArmor?.piece4Rating || '');
        const bestRating = sheetArmor ? (rating2Val >= rating4Val ? sheetArmor.piece2Rating : sheetArmor.piece4Rating) : '';

        let armorPerks: string[] = [];
        const armorPerksStr = el.getAttribute('data-aegis-armor-perks');
        if (armorPerksStr) {
          try { armorPerks = JSON.parse(armorPerksStr); } catch (e) {}
        }

        let armorStats: Record<string, number> | undefined;
        const armorStatsStr = el.getAttribute('data-aegis-armor-stats');
        if (armorStatsStr) {
          try { armorStats = JSON.parse(armorStatsStr); } catch (e) {}
        }

        const rawInstanceId = el.getAttribute('data-aegis-instance-id') || el.getAttribute('data-aegis-item-id') || undefined;
        const itemInfo: PlayerOwnedItemInfo = {
          name: weaponName,
          grade: bestRating,
          element: el,
          isPerfect: false,
          hash: parseInt(itemHashStr, 10),
          armorPerks,
          armorStats,
          instanceId: rawInstanceId,
        };

        const canonicalLookupKey = englishArmorName ? normName(englishArmorName) : normAName;
        const existing = playerVaultInventory.get(canonicalLookupKey) || [];
        const idx = existing.findIndex(item => (rawInstanceId && item.instanceId === rawInstanceId) || item.element === el);
        if (idx >= 0) existing[idx] = itemInfo;
        else existing.push(itemInfo);
        playerVaultInventory.set(canonicalLookupKey, existing);
        if (normAName !== canonicalLookupKey) {
          playerVaultInventory.set(normAName, existing);
        }

        if (armorSetName && armorSetName !== canonicalLookupKey && armorSetName !== normAName) {
          const existingSet = playerVaultInventory.get(armorSetName) || [];
          const sIdx = existingSet.findIndex(item => (rawInstanceId && item.instanceId === rawInstanceId) || item.element === el);
          if (sIdx >= 0) existingSet[sIdx] = itemInfo;
          else existingSet.push(itemInfo);
          playerVaultInventory.set(armorSetName, existingSet);
        }
      }

      if (result.grade) {
        const isPopup = !IS_WINNOWER_HOST && el.matches('[class*="ItemPopup"], [class*="item-popup"], [class*="Sheet"], [class*="sheet"], .item-popup');
        const isItemTile = IS_WINNOWER_HOST
          ? el.hasAttribute('data-aegis-item-hash')
          : el.matches('[id^="item-"], [class*="StoreItem"], [class*="InventoryItem"], [class*="ItemTile"], [class*="item-tile"], .item-tile, .item');

        if (!isPopup && isItemTile) {
          injectBadge(el, result);
        } else if (!isPopup) {
          removeBadge(el);
        }

        // DIM-only, as in the weapon path: Winnower has no item popups.
        if (!IS_WINNOWER_HOST) {
          const popupContainer = isPopup ? el : el.closest('[class*="ItemPopup"], [class*="item-popup"], [class*="Sheet"], [class*="sheet"], .item-popup');
          if (popupContainer) {
            injectPopupSummary(popupContainer as HTMLElement, result, contentState.scoringSource, undefined, undefined, sheetArmor);
          }
        }

        const hoverTarget = IS_WINNOWER_HOST ? (winnowerNameCell(el) ?? el) : el;
        if (!isPopup && !hoverBoundItems.has(hoverTarget)) {
          hoverTarget.addEventListener('mouseenter', handleMouseEnter);
          hoverTarget.addEventListener('mouseleave', handleMouseLeave);
          if (IS_WINNOWER_HOST) {
            hoverTarget.addEventListener('click', handleCellPinClick, true);
          }
          hoverBoundItems.add(hoverTarget);
          hoverTarget.setAttribute('data-aegis-listeners', 'true');
        }
      } else {
        removeBadge(el);
        if (!IS_WINNOWER_HOST) {
          const popupContainer = el.closest('[class*="ItemPopup"], [class*="item-popup"], [class*="Sheet"], [class*="sheet"], .item-popup');
          if (popupContainer) {
            const summary = popupContainer.querySelector('.aegis-popup-summary');
            if (summary) summary.remove();
          }
        }
        if (el.hasAttribute('data-aegis-listeners')) {
          el.removeEventListener('mouseenter', handleMouseEnter);
          el.removeEventListener('mouseleave', handleMouseLeave);
          hoverBoundItems.delete(el);
          el.removeAttribute('data-aegis-listeners');
        }
      }
    } catch (err) {
      console.error('Error processing armor element in content script:', err);
    }
    return;
  }

  if (!itemHashStr || !perkHashesStr) {
    return;
  }

  try {
    const itemHash = parseInt(itemHashStr, 10);
    const instanceId = el.getAttribute('data-aegis-instance-id');
    const activePerksDataStr = el.getAttribute('data-aegis-active-perk-hashes');
    // Winnower's name cell excludes the surrounding verdict and perk text.
    const elText = IS_WINNOWER_HOST ? winnowerNameCell(el)?.textContent || '' : el.textContent || '';
    const rawInstanceId = instanceId || el.id.replace('item-', '');
    const inventoryId = !IS_WINNOWER_HOST && el.closest('.sub-bucket .item-drag-container') ? instanceId : null;
    // Tile text only affects evaluation when choosing between weapon versions.
    const lookupName = weaponLookupName(weaponName, itemHash);
    const baseName = cleanWeaponNameBase(lookupName);
    const hasVariants = [contentState.aegisSheetDb, contentState.aegisSheetDbPvE, contentState.aegisSheetDbPvP].some(db =>
      (db?.variants?.[baseName] || db?.variants?.[lookupName] || []).length > 1);
    const textSignals = hasVariants ? elText : '';
    const signature = [itemHashStr, weaponName, perkHashesStr, perksDataStr, activePerksDataStr, equippedMasterwork, textSignals];
    let cached = inventoryId ? inventoryEvaluations.get(inventoryId) : undefined;
    if (cached && !signature.every((value, i) => value === cached!.signature[i])) cached = undefined;

    const perkHashes = cached?.perkHashes || perkHashesStr
      .split(',')
      .map((h) => parseInt(h.trim(), 10))
      .filter((h) => !isNaN(h));

    let perksMap: Record<number, { name: string; icon: string }> = cached?.perksMap || {};
    const perkIcons: [string, string][] = cached?.perkIcons || [];
    if (!cached && perksDataStr) {
      try { perksMap = JSON.parse(perksDataStr); } catch (e) { /* ignore */ }
      for (const p of Object.values(perksMap)) {
        if (p && p.name && p.icon) {
          const cleanName = cleanPerkName(p.name);
          perkIcons.push([cleanName, p.icon], [p.name.toLowerCase().trim(), p.icon]);
        }
      }
    }
    for (const [name, icon] of perkIcons) contentState.perkNameToIcon[name] = icon;

    // Build perkNames from the perksDataMap (all hashes → names) for name-based matching fallback
    const perkNames = cached?.perkNames || Object.values(perksMap)
      .map(p => p?.name?.toLowerCase().trim())
      .filter(Boolean) as string[];

    if (instanceId && weaponName && weaponName !== 'Unknown Weapon') {
      ownedItemsMap.set(instanceId, {
        instanceId,
        name: weaponName,
        hash: itemHash,
        perkHashes,
        perkNames,
      });
    }

    // Read the categorized possible perks written by the main world script (perk1s/perk2s separated by column)
    const possiblePerksAttr = el.getAttribute('data-aegis-weapon-possible-perks');
    if (possiblePerksAttr && weaponName && weaponName !== 'Unknown Weapon') {
      try {
        const possible = JSON.parse(possiblePerksAttr);
        const norm = weaponName.toLowerCase().trim();
        // Only update if we got real perk data (non-empty perk columns)
        if (possible && (possible.perk1s?.length > 0 || possible.perk2s?.length > 0 || possible.barrels?.length > 0)) {
          const existing = contentState.weaponPossiblePerksCache[norm];
          if (!existing || !existing.isFromManifest) {
            contentState.weaponPossiblePerksCache[norm] = possible;
          }
        }
      } catch (e) { /* ignore */ }
    }

    let activeHashes: number[] = cached?.activeHashes || [];
    if (!cached && activePerksDataStr) {
      activeHashes = activePerksDataStr.split(',').map(Number).filter(h => !isNaN(h) && h > 0);
    }

    const evaluation = cached ? cached.value : evaluateWeapon(
      weaponName, itemHash, perkHashes, perksMap, activeHashes, elText, rawInstanceId, equippedMasterwork,
      getWeaponEvaluationContext(),
    );
    if (inventoryId && cached?.value !== evaluation) {
      inventoryEvaluations.delete(inventoryId);
      if (inventoryEvaluations.size >= 1500) inventoryEvaluations.delete(inventoryEvaluations.keys().next().value!);
      inventoryEvaluations.set(inventoryId, { signature, value: evaluation, perkHashes, perksMap, perkNames, activeHashes, perkIcons });
    }
    // Clone result so display-tier formatting does not mutate the cached evaluation
    const result: ScoringResult = { ...evaluation.result };
    const {
      sheetPerks, sheetWeapon, bestAlternative,
      isBestInClass, sheetWeaponPvE, sheetWeaponPvP, sheetPerksPvE,
      sheetPerksPvP, pveResult, pvpResult, bestAlternativePvE,
      bestAlternativePvP, isBestInClassPvE, isBestInClassPvP, hasSheetData,
      normWName, shoppingItem, shoppingAlt, shoppingItemPvE,
      shoppingAltPvE, shoppingItemPvP, shoppingAltPvP, dualInfo,
    } = evaluation;

    // Store evaluation payload in GC-safe, strongly typed WeakMap
    weaponDataMap.set(el, {
      result,
      name: weaponName,
      perksMap,
      activeHashes,
      sheetWeapon: hasSheetData ? sheetWeapon : null,
      bestAlternative,
      isBestInClass,
      sheetPerks: hasSheetData ? sheetPerks : null,
      equippedMasterwork: equippedMasterwork || null,
      shoppingItem,
      shoppingAlt,
      dualInfo,
      shoppingItemPvE,
      shoppingAltPvE,
      shoppingItemPvP,
      shoppingAltPvP,
      sheetWeaponPvE,
      sheetWeaponPvP,
      sheetPerksPvE,
      sheetPerksPvP,
      pveResult,
      pvpResult,
      bestAlternativePvE,
      bestAlternativePvP,
      isBestInClassPvE,
      isBestInClassPvP,
    });

    // Index into playerVaultInventory for Shopping List Audit
    if (result.grade && !el.closest('[class*="Compare"], [class*="compare"]')) {
      const lookupKey = normWName;
      const existing = playerVaultInventory.get(lookupKey) || [];
      const instId = el.getAttribute('data-aegis-instance-id') || el.getAttribute('data-aegis-item-id') || undefined;
      const idx = existing.findIndex(item => (instId && item.instanceId === instId) || item.element === el);
      const itemInfo: PlayerOwnedItemInfo = {
        name: weaponName,
        grade: result.grade,
        element: el,
        isPerfect: !!result.isPerfect5of5,
        hash: itemHash,
        matchedPerks: sheetPerks ? sheetPerks.matched : undefined,
        perkHashes: result.matchedPerks,
        equippedMasterwork: equippedMasterwork || undefined,
        instanceId: instId,
        potentialGrade: result.potentialGrade,
        upgradeAvailable: result.upgradeAvailable,
        isOmniRoll: result.isOmniRoll,
        isPerfect5of5: result.isPerfect5of5
      };
      if (idx >= 0) {
        existing[idx] = itemInfo;
      } else {
        existing.push(itemInfo);
      }
      playerVaultInventory.set(lookupKey, existing);
    }

    if (result.grade && contentState.aegisMode !== 'both') {
      const isExotic = sheetWeapon && (sheetWeapon.exoticViability || sheetWeapon.source === 'Exotic');
      if (isExotic && sheetWeapon && sheetWeapon.tier) {
        result.grade = sheetWeapon.tier.trim();
      } else {
        const formatted = formatRollDisplayGrade({
          activeGrade: result.grade,
          potentialGrade: result.potentialGrade,
          gradeDisplayMode: contentState.aegisGradeDisplayMode,
          twoTier: contentState.aegisTwoTier,
          archetypeTier: sheetWeapon?.tier,
        });
        if (formatted.hasHigherPotential) {
          result.upgradeAvailable = true;
        }
        result.grade = formatted.displayGrade;
      }
    }

    if (result.grade) {
      const isPopup = !IS_WINNOWER_HOST && el.matches('.item-popup, [class*="item-popup"], [class*="ItemPopup"]');
      const isItemTile = IS_WINNOWER_HOST
        ? el.hasAttribute('data-aegis-item-hash')
        : el.matches('[id^="item-"], [class*="StoreItem"], [class*="InventoryItem"], [class*="ItemTile"], [class*="item-tile"], .item-tile, .item');

      // Inject rank badge (only if it's a valid item tile and NOT the popup container itself)
      if (!isPopup && isItemTile) {
        if (result.isOmniRoll) {
          el.setAttribute('data-aegis-omni', 'true');
        } else {
          el.removeAttribute('data-aegis-omni');
        }
        if (result.isPerfect5of5) {
          el.setAttribute('data-aegis-perfect', 'true');
        } else {
          el.removeAttribute('data-aegis-perfect');
        }
        injectBadge(el, result);
      } else if (!isPopup) {
        removeBadge(el);
      }

      // Inject popup summary card if inside a details popup. DIM-only: Winnower
      // has no item popups (and [class*="Sheet"] could false-positive there).
      if (!IS_WINNOWER_HOST) {
        const popupContainer = isPopup ? el : el.closest('.item-popup, [class*="item-popup"], [class*="ItemPopup"]');
        if (popupContainer) {
          injectPopupSummary(
            popupContainer as HTMLElement,
            result,
            contentState.scoringSource,
            sheetWeapon || undefined,
            sheetPerks,
            undefined,
            equippedMasterwork,
            contentState.aegisMode === 'both' ? {
              sheetWeaponPvE,
              sheetWeaponPvP,
              sheetPerksPvE,
              sheetPerksPvP,
              pveResult,
              pvpResult,
              bestAlternativePvE,
              bestAlternativePvP,
              isBestInClassPvE,
              isBestInClassPvP,
              shoppingItemPvE,
              shoppingAltPvE,
              shoppingItemPvP,
              shoppingAltPvP
            } : undefined
          );
        }

        // Inject Armory page enhancements (Meta category rank banner & integrated recommendations)
        const armoryContainer = el.closest('.armory, [class*="armory" i]') as HTMLElement | null;
        if (armoryContainer && contentState.aegisArmoryEnabled) {
          injectArmoryEnhancements(
            armoryContainer,
            result,
            contentState.scoringSource,
            sheetWeapon || undefined,
            sheetPerks,
            equippedMasterwork,
            contentState.aegisMode === 'both' ? {
              sheetWeaponPvE,
              sheetWeaponPvP,
              sheetPerksPvE,
              sheetPerksPvP,
              pveResult,
              pvpResult,
              bestAlternativePvE,
              bestAlternativePvP,
              isBestInClassPvE,
              isBestInClassPvP,
              shoppingItemPvE,
              shoppingAltPvE,
              shoppingItemPvP,
              shoppingAltPvP
            } : undefined
          );
        }
      }

      // Hover binds to the name cell on Winnower because a full-width row
      // anchor defeats side placement and fires on every row during vertical travel.
      const hoverTarget = IS_WINNOWER_HOST ? (winnowerNameCell(el) ?? el) : el;
      if (!isPopup && isItemTile && !hoverBoundItems.has(hoverTarget)) {
        hoverTarget.addEventListener('mouseenter', handleMouseEnter);
        hoverTarget.addEventListener('mouseleave', handleMouseLeave);
        if (IS_WINNOWER_HOST) {
          hoverTarget.addEventListener('click', handleCellPinClick, true);
        }
        hoverBoundItems.add(hoverTarget);
        hoverTarget.setAttribute('data-aegis-listeners', 'true');
      } else if (!isItemTile && hoverTarget.hasAttribute('data-aegis-listeners')) {
        hoverTarget.removeEventListener('mouseenter', handleMouseEnter);
        hoverTarget.removeEventListener('mouseleave', handleMouseLeave);
        hoverTarget.removeEventListener('click', handleCellPinClick, true);
        hoverBoundItems.delete(hoverTarget);
        hoverTarget.removeAttribute('data-aegis-listeners');
      }
    } else {
      // If graded previously but now has no grade, remove UI
      removeBadge(el);
      const popupContainer = el.closest('[class*="ItemPopup"], [class*="item-popup"], [class*="Sheet"], [class*="sheet"], .item-popup');
      if (popupContainer) {
        const summary = popupContainer.querySelector('.aegis-popup-summary');
        if (summary) summary.remove();
      }
      if (el.hasAttribute('data-aegis-listeners')) {
        el.removeEventListener('mouseenter', handleMouseEnter);
        el.removeEventListener('mouseleave', handleMouseLeave);
        hoverBoundItems.delete(el);
        el.removeAttribute('data-aegis-listeners');
      }
    }
  } catch (err) {
    console.error('Error processing element in content script:', err);
  }
}

/**
 * Scans the page DOM for annotated item elements and processes them.
 */
export function reprocessAllElements(callbacks: ItemProcessorCallbacks) {
  inventoryEvaluations.clear();
  clearWeaponFallbackCache();
  callbacks.setupRegistryObserver();
  callbacks.setupSearchFilterObserver();

  // Prune detached items to prevent memory leaks across route changes
  for (const [key, items] of playerVaultInventory.entries()) {
    const valid = items.filter(item => item.element?.isConnected);
    if (valid.length === 0) {
      playerVaultInventory.delete(key);
    } else {
      playerVaultInventory.set(key, valid);
    }
  }

  const elements = document.querySelectorAll<HTMLElement>('[data-aegis-item-hash]');
  for (let i = 0; i < elements.length; i++) {
    processElement(elements[i]);
  }
  const explorerPanel = document.querySelector('.aegis-explorer-panel');
  if (explorerPanel && explorerPanel.classList.contains('open')) {
    callbacks.renderResults();
  }
  evaluateAegisFiltering();
}

let itemObserver: MutationObserver | null = null;

export function startItemObserver(callbacks: Pick<ItemProcessorCallbacks, 'setupRegistryObserver' | 'setupSearchFilterObserver'>) {
  if (itemObserver) return;

  // Mutations are batched and processed once per animation frame instead of
  // running processElement + opacity sync for every single mutation record.
  const pendingProcessTargets = createItemQueue(item => processElement(item), items => {
    callbacks.setupRegistryObserver();
    callbacks.setupSearchFilterObserver();
    evaluateAegisFiltering(items);
    scheduleOpacityUpdate(items);
  });

  itemObserver = new MutationObserver((mutations) => {
    for (const mutation of withoutTileReorders(mutations)) {
      // Check if the custom data attributes were modified
      if (mutation.type === 'attributes') {
        pendingProcessTargets.add(mutation.target as HTMLElement);
      }

      // Check for added nodes that might contain our attributes
      if (mutation.type === 'childList') {
        const removedBadge = Array.from(mutation.removedNodes).some(node =>
          node instanceof Element && (node.matches('.aegis-badge') || node.querySelector('.aegis-badge'))
        );
        if (removedBadge && mutation.target instanceof Element) {
          const item = mutation.target.closest<HTMLElement>('[data-aegis-item-hash]');
          if (item && contentState.aegisBadgeVisibility[badgeCategory(item)] !== 'off' && !item.querySelector('.aegis-badge')) {
            pendingProcessTargets.add(item);
          }
        }
        mutation.addedNodes.forEach((node) => {
          if (node instanceof HTMLElement) {
            if (node.hasAttribute('data-aegis-item-hash')) {
              pendingProcessTargets.add(node);
            }
            // Scan children
            const children = node.querySelectorAll<HTMLElement>('[data-aegis-item-hash]');
            children.forEach((child) => pendingProcessTargets.add(child));
          }
        });
        if (IS_WINNOWER_HOST && mutation.removedNodes.length > 0 && hasActiveTooltipAnchor()) {
          scheduleTooltipAnchorCheck();
        }
      }
    }
  });

  const attach = () => {
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', attach, { once: true });
      return;
    }
    itemObserver!.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ITEM_ATTRIBUTES,
    });
  };
  attach();
}
