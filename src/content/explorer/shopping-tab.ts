import { gradeValue as getGradeValue } from '../../grading';
import { hideTooltip, showTooltip } from '../../tooltip';
import { getLocalizedRole, t } from '../../i18n';
import { getLocalizedPerkName, getPerkIcon } from '../../hash-translator';
import { getLocalizedSourceText } from '../../evaluation-i18n';
import { refreshLocalizedNames, renderLocalizedName } from '../../localized-display';
import { AegisSheetDatabase, AegisSheetWeapon, AegisShoppingItem, ScoringResult } from '../../types';
import { triggerDimSearch } from '../dim-search';
import { formatRollDisplayGrade } from '../grade-format';
import { cleanPerkName, normName } from '../normalize';
import { scoreSheetWeapon } from '../sheet-scoring';
import { contentState, expandedShoppingCards, getScoringContext, PlayerOwnedItemInfo, playerVaultInventory, weaponDataMap } from '../state';
import { findAegisWeapon } from '../weapon-lookup';

export function renderCompactShoppingPerkChip(perkName: string, isCol1: boolean): string {
  const trimmed = perkName.trim();
  if (!trimmed || trimmed === '-' || trimmed.toLowerCase() === 'n/a') return '';
  const cleanName = cleanPerkName(trimmed);
  const displayName = getLocalizedPerkName(trimmed);
  const icon = getPerkIcon(trimmed) || contentState.perkNameToIcon[normName(trimmed)] || contentState.perkNameToIcon[cleanName.toLowerCase()] || contentState.perkNameToIcon[trimmed.toLowerCase().trim()];
  const iconHtml = icon ? `<img src="https://www.bungie.net${icon}" class="aegis-shopping-chip-icon" />` : '';
  const colClass = isCol1 ? 'col1' : 'col2';
  return `
    <span class="aegis-shopping-perk-chip ${colClass}" title="${trimmed}">
      ${iconHtml}
      <span class="aegis-shopping-chip-text">${renderLocalizedName('perk', trimmed, displayName)}</span>
    </span>
  `;
}

export function isShoppingItemArmor(item: AegisShoppingItem): boolean {
  if (item.isArmor) return true;
  const n = normName(item.name);
  const activeDb = (contentState.aegisMode === 'pvp' ? contentState.aegisSheetDbPvP : contentState.aegisSheetDbPvE) || contentState.aegisSheetDb;
  if (activeDb?.armorAegis && activeDb.armorAegis[n]) return true;
  if (activeDb?.armor && activeDb.armor[n]) return true;
  const r = item.role.toLowerCase();
  if (r.includes('pcs') || r.includes('dr') || r.includes('armor') || r.includes('regen') || r.includes('augmentation')) return true;
  const c1 = item.column1.toLowerCase();
  if (c1.includes('specialist') || c1.includes('powerhouse') || c1.includes('gunner') || c1.includes('skirmisher')) return true;
  return false;
}

export function isShoppingItemExotic(item: AegisShoppingItem): boolean {
  if (item.isExotic) return true;
  const n = normName(item.name);
  const activeDb = (contentState.aegisMode === 'pvp' ? contentState.aegisSheetDbPvP : contentState.aegisSheetDbPvE) || contentState.aegisSheetDb;
  const w = activeDb?.weapons[n];
  if (w && (w.tier?.toLowerCase() === 'exotic' || w.rank?.toLowerCase() === 'exotic')) return true;
  if (item.role.toLowerCase().includes('exotic')) return true;
  if (item.source.toLowerCase().includes('monument') || item.source.toLowerCase().includes('kiosk') || item.source.toLowerCase().includes('rahool')) return true;
  return false;
}

export function formatShoppingBadgeHtml(
  rawGrade: string,
  options: {
    potentialGrade?: string;
    isOmniRoll?: boolean;
    isPerfect5of5?: boolean;
    upgradeAvailable?: boolean;
    sheetWeapon?: AegisSheetWeapon;
    isArmor?: boolean;
  } = {}
): string {
  if (!rawGrade) return '';
  const { potentialGrade, isOmniRoll, isPerfect5of5, upgradeAvailable, sheetWeapon, isArmor } = options;

  const { displayGrade: finalGradeStr, displayRollGrade, hasHigherPotential } = formatRollDisplayGrade({
    activeGrade: rawGrade,
    potentialGrade,
    gradeDisplayMode: contentState.aegisGradeDisplayMode,
    twoTier: contentState.aegisTwoTier,
    archetypeTier: sheetWeapon?.tier,
    isArmor,
  });

  const isDual = finalGradeStr.includes('➔');
  const isTwoTier = contentState.aegisTwoTier && !isArmor && !!(sheetWeapon && sheetWeapon.tier);

  let baseLetter = '';
  if (isDual) {
    const parts = finalGradeStr.split('➔');
    const potPart = parts[1] || parts[0];
    baseLetter = potPart.toLowerCase().trim().charAt(0);
  } else if (isTwoTier) {
    baseLetter = displayRollGrade.charAt(0).toLowerCase();
  } else {
    baseLetter = finalGradeStr ? finalGradeStr.charAt(0).toLowerCase() : '';
  }

  const styleKey = contentState.aegisBadgeStyle === 'footer' ? 'notch' : contentState.aegisBadgeStyle;
  const classes = [
    'aegis-shopping-item-badge',
    `aegis-badge-${baseLetter}`,
    `aegis-style-${styleKey}`
  ];

  if (isTwoTier || isDual || isOmniRoll || isPerfect5of5) {
    classes.push('aegis-badge-wide');
  }
  if (isDual) {
    classes.push('aegis-badge-dual');
  }
  if (isOmniRoll) {
    classes.push('aegis-badge-omni');
  }
  if (isPerfect5of5 && !isDual) {
    classes.push('aegis-badge-perfect');
  }

  let text = finalGradeStr;
  if (isOmniRoll) {
    if (styleKey === 'classic') text = `✦ ${finalGradeStr}`;
  } else if (isPerfect5of5 && !isDual) {
    if (styleKey === 'classic') text = `★ ${finalGradeStr}`;
  }

  let arrowHtml = '';
  if (upgradeAvailable || hasHigherPotential) {
    arrowHtml = '<span class="aegis-badge-upgrade-arrow">▲</span>';
  }

  return `<span class="${classes.join(' ')}">${text}${arrowHtml}</span>`;
}

export function getLiveEvaluatedCopyInfo(copy: PlayerOwnedItemInfo, sheetWFallback?: AegisSheetWeapon | null) {
  const data = weaponDataMap.get(copy.element);
  if (data && data.perksMap && data.activeHashes) {
    const perksMap = data.perksMap;
    const activeHashes = data.activeHashes;
    const sheetW = findAegisWeapon(copy.name, perksMap, activeHashes, undefined, copy.hash, contentState.aegisSheetDb) || sheetWFallback;
    if (sheetW) {
      const score = scoreSheetWeapon(sheetW, perksMap, activeHashes, getScoringContext(), undefined, data.equippedMasterwork || '');
      return {
        grade: score.result.grade || copy.grade,
        potentialGrade: score.potentialGrade,
        upgradeAvailable: !!score.result.upgradeAvailable,
        isOmniRoll: !!score.result.isOmniRoll,
        isPerfect5of5: !!score.result.isPerfect5of5,
        sheetWeapon: sheetW
      };
    }
  }
  return {
    grade: copy.grade,
    potentialGrade: copy.potentialGrade,
    upgradeAvailable: copy.upgradeAvailable,
    isOmniRoll: copy.isOmniRoll,
    isPerfect5of5: copy.isPerfect5of5 || copy.isPerfect,
    sheetWeapon: sheetWFallback
  };
}

export interface ShoppingTabCallbacks {
  onRerender: () => void;
  showTooltipForElement: (dataEl: HTMLElement, anchor: HTMLElement) => boolean;
}

type LiveEvalFn = (copy: PlayerOwnedItemInfo, sheetWFallback?: AegisSheetWeapon | null) => ReturnType<typeof getLiveEvaluatedCopyInfo>;

function renderShoppingCardBodyHtml(
  item: AegisShoppingItem,
  isArmor: boolean,
  db: AegisSheetDatabase,
  getCachedLiveEval: LiveEvalFn
): string {
  const normItemName = normName(item.name);
  const ownedList = playerVaultInventory.get(normItemName) || [];

  const validAlts = (item.alternatives || []).filter(a => {
    const u = a.toUpperCase().trim();
    return u && u !== 'N/A' && u !== '-' && u !== 'NA' && u !== 'NONE' && u !== 'N' && u !== 'A';
  });

  let altHtml = '';
  if (!isArmor) {
    altHtml = `
      <div class="aegis-shopping-copies-drawer">
        <div class="aegis-copies-drawer-title">${t('viableAlternatives').toUpperCase()} (${validAlts.length}):</div>
        ${validAlts.length === 0 ? `<div class="aegis-copy-empty">${t('noAlternatives')}</div>` : `
          <div class="aegis-copies-list">
            ${validAlts.map((altName, aIdx) => {
              const normAlt = normName(altName);
              const altOwnedList = playerVaultInventory.get(normAlt) || [];
              const altSheetW = db.weapons[normAlt] || db.weapons[normName(altName.replace(/\s*\([^)]+\)\s*$/, '').trim())];

              let bestAltEval: ReturnType<typeof getLiveEvaluatedCopyInfo> | null = null;
              if (altOwnedList.length > 0) {
                let highest = -1;
                for (const o of altOwnedList) {
                  const lEval = getCachedLiveEval(o, altSheetW);
                  const v = getGradeValue(lEval.grade);
                  if (v > highest) {
                    highest = v;
                    bestAltEval = lEval;
                  }
                }
              }

              const badgeHtml = bestAltEval
                ? formatShoppingBadgeHtml(bestAltEval.grade, {
                  potentialGrade: bestAltEval.potentialGrade,
                  isOmniRoll: bestAltEval.isOmniRoll,
                  isPerfect5of5: bestAltEval.isPerfect5of5,
                  upgradeAvailable: bestAltEval.upgradeAvailable,
                  sheetWeapon: bestAltEval.sheetWeapon || altSheetW,
                  isArmor: false
                })
                : `<span class="aegis-status-pill status-missing aegis-status-pill-compact">${t('statusMissing')}</span>`;

              return `
                <div class="aegis-shopping-copy-row aegis-shopping-alt-row-item" data-alt-name="${altName.replace(/"/g, '&quot;')}" data-search-name="${altName.replace(/"/g, '&quot;')}">
                  <div class="aegis-copy-info">
                    <span class="aegis-copy-num">#${aIdx + 1}</span>
                    <span class="aegis-shopping-alt-name">${renderLocalizedName('weapon', altName)}</span>
                    ${badgeHtml}
                  </div>
                  <button type="button" class="aegis-btn-locate-copy aegis-btn-find-alt" data-search-name="${altName.replace(/"/g, '&quot;')}">${t('findInVault')}</button>
                </div>
              `;
            }).join('')}
          </div>
        `}
      </div>
    `;
  }

  let perksSectionHtml = '';
  if (isArmor) {
    perksSectionHtml = `
      <div class="aegis-shopping-perks-section">
        <div class="aegis-shopping-perks-col-group">
          <span class="aegis-perks-label">${t('shoppingTargetArchetype').toUpperCase()}:</span>
          <div class="aegis-shopping-chips-list">
            ${item.column1.split(/[\/\n\\]+/).map(a => `<span class="aegis-shopping-perk-chip archetype-chip">${a.trim()}</span>`).join('')}
          </div>
        </div>
        ${item.column2 && item.column2 !== 'N/A' && item.column2 !== '-' ? `
          <div class="aegis-shopping-col-divider">+</div>
          <div class="aegis-shopping-perks-col-group">
            <span class="aegis-perks-label">${t('shoppingBonusStat').toUpperCase()}:</span>
            <div class="aegis-shopping-chips-list">
              ${item.column2.split(/[\/\n\\]+/).map(a => `<span class="aegis-shopping-perk-chip archetype-chip">${a.trim()}</span>`).join('')}
            </div>
          </div>
        ` : ''}
      </div>
    `;
  } else {
    perksSectionHtml = `
      <div class="aegis-shopping-perks-section">
        <div class="aegis-shopping-perks-col-group">
          <span class="aegis-perks-label">${t('perk1').toUpperCase()}:</span>
          <div class="aegis-shopping-chips-list">
            ${item.column1.split(/[\/\n\\]+/).map(p => renderCompactShoppingPerkChip(p, true)).join('')}
          </div>
        </div>
        ${item.column2 && item.column2 !== 'N/A' && item.column2 !== '-' ? `
          <div class="aegis-shopping-col-divider">+</div>
          <div class="aegis-shopping-perks-col-group">
            <span class="aegis-perks-label">${t('perk2').toUpperCase()}:</span>
            <div class="aegis-shopping-chips-list">
              ${item.column2.split(/[\/\n\\]+/).map(p => renderCompactShoppingPerkChip(p, false)).join('')}
            </div>
          </div>
        ` : ''}
      </div>
    `;
  }

  const copiesDrawerHtml = `
    <div class="aegis-shopping-copies-drawer">
      <div class="aegis-copies-drawer-title">${t('ownedInVault').toUpperCase()} (${ownedList.length}):</div>
      ${ownedList.length === 0 ? `<div class="aegis-copy-empty">${t('notInInventory')} (${t('countInVault', { count: 0 })}).</div>` : `
        <div class="aegis-copies-list">
          ${ownedList.map((copy, cIdx) => {
            const sheetW = db.weapons[normItemName] || db.weapons[normName(item.name.replace(/\s*\([^)]+\)\s*$/, '').trim())];
            const liveEval = getCachedLiveEval(copy, sheetW);
            const copyBadgeHtml = !isArmor && liveEval.grade
              ? formatShoppingBadgeHtml(liveEval.grade, {
                potentialGrade: liveEval.potentialGrade,
                isOmniRoll: liveEval.isOmniRoll,
                isPerfect5of5: liveEval.isPerfect5of5,
                upgradeAvailable: liveEval.upgradeAvailable,
                sheetWeapon: liveEval.sheetWeapon || sheetW,
                isArmor: false
              })
              : '';
            let perksHtml = '';

            if (isArmor) {
              const KNOWN_ARCHETYPES = ['powerhouse', 'specialist', 'gunner', 'skirmisher', 'brawler', 'paragon', 'tank', 'tactician'];
              const targetArchetypes = item.column1.toLowerCase().split(/[\/\n\\]+/).map(a => a.trim()).filter(Boolean);
              const matchedArchetypes = (copy.armorPerks || []).filter(p => {
                const pLow = p.toLowerCase();
                return targetArchetypes.some(t => t && t !== 'n/a' && t !== '-' && pLow.includes(t)) || KNOWN_ARCHETYPES.some(k => pLow.includes(k));
              });
              if (matchedArchetypes.length > 0) {
                perksHtml = matchedArchetypes.map(p => {
                  return `<span class="aegis-shopping-copy-perk-chip archetype-chip"><span>${p}</span></span>`;
                }).join('');
              }
            } else {
              const data = weaponDataMap.get(copy.element);
              let traitChips: { name: string; icon?: string }[] = [];

              if (data?.sheetPerks) {
                const sheetPerks = data.sheetPerks;
                const allPerks = sheetPerks.all || [...sheetPerks.matched, ...sheetPerks.missing];
                const activeTraits = allPerks.filter(p => (p.type === 'perk1' || p.type === 'perk2') && p.status === 'active');
                if (activeTraits.length > 0) {
                  traitChips = activeTraits.map(p => ({ name: p.name, icon: p.icon }));
                }
              }

              if (traitChips.length === 0 && copy.matchedPerks) {
                const traits = copy.matchedPerks.filter(p => p.type === 'perk1' || p.type === 'perk2');
                if (traits.length > 0) {
                  traitChips = traits.map(p => ({ name: p.name, icon: p.icon }));
                }
              }

              if (traitChips.length > 0) {
                perksHtml = traitChips.map(p => {
                  const icon = p.icon || getPerkIcon(p.name) || contentState.perkNameToIcon[normName(p.name)];
                  const iconHtml = icon ? `<img src="https://www.bungie.net${icon}" class="aegis-shopping-chip-icon" />` : '';
                  return `<span class="aegis-shopping-copy-perk-chip" title="${p.name}">${iconHtml}<span>${p.name}</span></span>`;
                }).join('');
              }
            }

            return `
              <div class="aegis-shopping-copy-row" data-shopping-name="${item.name.replace(/"/g, '&quot;')}" data-copy-idx="${cIdx}">
                <div class="aegis-copy-info">
                  <span class="aegis-copy-num">#${cIdx + 1}</span>
                  ${copyBadgeHtml}
                  ${perksHtml ? `<div class="aegis-copy-perks-container">${perksHtml}</div>` : ''}
                </div>
                <button type="button" class="aegis-btn-locate-copy" data-action="locate-copy" data-search-name="${item.name.replace(/"/g, '&quot;')}">${t('findInVault')}</button>
              </div>
            `;
          }).join('')}
        </div>
      `}
    </div>
  `;

  return `
    <div class="aegis-shopping-card-body">
      <div class="aegis-shopping-meta-row">
        <span><strong>${t('farmingSource')}:</strong> <span class="aegis-shopping-source-val">${getLocalizedSourceText(item.source)}</span></span>
        ${item.role ? `<span><strong>${t('itemRole')}:</strong> <span class="aegis-shopping-role-val">${getLocalizedRole(item.role)}</span></span>` : ''}
      </div>
      ${perksSectionHtml}
      ${altHtml}
      ${copiesDrawerHtml}
      <div class="aegis-shopping-card-actions">
        <button type="button" class="aegis-action-btn aegis-btn-find-vault" data-search-name="${item.name.replace(/"/g, '&quot;')}">${t('findInVault')}</button>
        ${!isArmor ? (() => {
          const baseNameForReport = normItemName.replace(/\s*\([^)]+\)\s*$/, '').trim();
          const weaponHashForReport = contentState.nameToHash[normItemName] || contentState.nameToHash[baseNameForReport];
          if (weaponHashForReport) {
            return `<a class="aegis-action-btn aegis-btn-report aegis-shopping-report-link" href="https://destiny.report/w/${weaponHashForReport}" target="_blank" rel="noopener noreferrer">Destiny.Report ↗</a>`;
          } else {
            return `<a class="aegis-action-btn aegis-btn-report aegis-shopping-report-link" href="https://destiny.report/weapons?search=${encodeURIComponent(item.name)}" target="_blank" rel="noopener noreferrer">Destiny.Report ↗</a>`;
          }
        })() : ''}
      </div>
    </div>
  `;
}

function bindShoppingCardBodyEvents(
  container: ParentNode,
  db: AegisSheetDatabase,
  callbacks: ShoppingTabCallbacks
) {
  // Bind Copy row hover listeners to trigger tooltip
  container.querySelectorAll('.aegis-shopping-copy-row').forEach(row => {
    const itemName = row.getAttribute('data-shopping-name');
    const cIdxStr = row.getAttribute('data-copy-idx');
    if (!itemName || cIdxStr === null) return;
    const norm = normName(itemName);
    const cIdx = parseInt(cIdxStr, 10);
    const owned = playerVaultInventory.get(norm) || [];
    const copy = owned[cIdx];

    if (copy && copy.element) {
      row.addEventListener('mouseenter', () => {
        callbacks.showTooltipForElement(copy.element, row as HTMLElement);
      });
      row.addEventListener('mouseleave', () => {
        hideTooltip();
      });
    }
  });

  // Bind Alternative row hover listeners to trigger tooltip
  container.querySelectorAll('.aegis-shopping-alt-row-item').forEach(row => {
    const altName = row.getAttribute('data-alt-name');
    if (!altName) return;
    const norm = normName(altName);
    const owned = playerVaultInventory.get(norm) || [];
    const copy = owned.length > 0 ? owned[0] : null;

    row.addEventListener('mouseenter', () => {
      if (copy && copy.element) {
        callbacks.showTooltipForElement(copy.element, row as HTMLElement);
      } else {
        const sheetW = db.weapons[norm] || db.weapons[normName(altName.replace(/\s*\([^)]+\)\s*$/, '').trim())];
        if (sheetW) {
          const mockResult: ScoringResult = {
            grade: sheetW.rank || sheetW.tier || '★ S',
            matchPercentage: 100,
            matchedPerks: [],
            missingPerks: [],
            notes: sheetW.notes || '',
            wishlistPerks: []
          };
          showTooltip(
            row as HTMLElement,
            mockResult,
            sheetW.name || altName,
            {},
            [],
            false,
            sheetW,
            undefined,
            false,
            undefined,
            contentState.perkNameToIcon,
            undefined,
            undefined,
            contentState.aegisMode as any,
            contentState.aegisPerkOrder,
            undefined,
            undefined,
            {
              compactPerksMatrix: contentState.aegisCompactPerksMatrix,
              autoMaxHeight: contentState.aegisAutoMaxHeight,
              tooltipWidthMode: contentState.aegisTooltipWidthMode,
              tooltipWidth: contentState.aegisTooltipWidth
            }
          );
        }
      }
    });
    row.addEventListener('mouseleave', () => {
      hideTooltip();
    });

    row.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (target.closest('button')) return;
      const targetName = row.getAttribute('data-search-name');
      if (targetName) triggerDimSearch(targetName);
    });
  });

  container.querySelectorAll('[data-action="locate-copy"]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const targetName = (btn as HTMLElement).getAttribute('data-search-name');
      if (targetName) triggerDimSearch(targetName);
    });
  });

  container.querySelectorAll('.aegis-btn-find-vault, .aegis-btn-find-alt').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const targetName = (btn as HTMLElement).getAttribute('data-search-name');
      if (targetName) {
        triggerDimSearch(targetName);
      }
    });
  });

  container.querySelectorAll('.aegis-btn-report').forEach(link => {
    link.addEventListener('click', (e) => {
      e.stopPropagation();
    });
  });
}

export function renderShoppingTab(
  resultsContainer: HTMLElement,
  savedScrollTop: number,
  db: AegisSheetDatabase,
  callbacks: ShoppingTabCallbacks
) {
  const activeShoppingDb = (contentState.aegisMode === 'pvp' ? contentState.aegisShoppingDbPvP : contentState.aegisShoppingDbPvE) || contentState.aegisShoppingDb;
  if (!activeShoppingDb || !activeShoppingDb.items || activeShoppingDb.items.length === 0) {
    const author = contentState.aegisMode === 'pvp' ? 'Finnald' : 'Aegis';
    resultsContainer.innerHTML = `
      <div class="aegis-explorer-empty aegis-shopping-empty">
        ${t('shoppingLoadingHint', { author })}<br/><br/>
        ${t('shoppingLoadingRetry')}
      </div>
    `;
    return;
  }

  const allItems = activeShoppingDb.items;
  const activeSheetDb = (contentState.aegisMode === 'pvp' ? contentState.aegisSheetDbPvP : contentState.aegisSheetDbPvE) || db;
  const filterText = (document.querySelector('.aegis-explorer-search-input') as HTMLInputElement)?.value.toLowerCase().trim() || '';

  // Per-render memoization cache for owned copy evaluations
  const evalCache = new Map<PlayerOwnedItemInfo, ReturnType<typeof getLiveEvaluatedCopyInfo>>();
  const getCachedLiveEval: LiveEvalFn = (copy, sheetWFallback) => {
    let cached = evalCache.get(copy);
    if (!cached) {
      cached = getLiveEvaluatedCopyInfo(copy, sheetWFallback);
      evalCache.set(copy, cached);
    }
    return cached;
  };

  // Compute readiness statistics
  let readyCount = 0;
  let suboptimalCount = 0;
  let missingCount = 0;
  let highReady = 0, highTotal = 0;
  let medReady = 0, medTotal = 0;
  let lowReady = 0, lowTotal = 0;
  let nicheReady = 0, nicheTotal = 0;

  interface EvaluatedShoppingItem {
    item: AegisShoppingItem;
    status: 'ready' | 'suboptimal' | 'missing';
    bestGrade: string;
    ownedCount: number;
  }

  const evaluatedList: EvaluatedShoppingItem[] = [];

  for (const item of allItems) {
    const normItemName = normName(item.name);
    const ownedList = playerVaultInventory.get(normItemName) || [];

    let status: 'ready' | 'suboptimal' | 'missing' = 'missing';
    let bestGrade = '';

    const isItemArmor = isShoppingItemArmor(item);

    if (ownedList.length > 0) {
      if (isItemArmor) {
        const targetArchetypes = item.column1.toLowerCase().split(/[\/\n\\]+/).map(a => a.trim()).filter(Boolean);
        let hasMatchingArchetype = false;

        for (const owned of ownedList) {
          if (owned.armorPerks && owned.armorPerks.length > 0) {
            for (const perk of owned.armorPerks) {
              const pLow = perk.toLowerCase();
              if (targetArchetypes.some(target => pLow.includes(target))) {
                hasMatchingArchetype = true;
                break;
              }
            }
          }
          if (hasMatchingArchetype) break;
        }

        if (hasMatchingArchetype) {
          status = 'ready';
          bestGrade = '';
        } else if (targetArchetypes.length > 0 && targetArchetypes[0] !== 'n/a' && targetArchetypes[0] !== '-') {
          status = 'suboptimal';
          bestGrade = '';
        } else {
          status = 'ready';
          bestGrade = '';
        }
      } else {
        const sheetW = activeSheetDb.weapons[normItemName] || activeSheetDb.weapons[normName(item.name.replace(/\s*\([^)]+\)\s*$/, '').trim())];
        let highestVal = -1;
        let bestOwnedEval: ReturnType<typeof getLiveEvaluatedCopyInfo> | null = null;
        for (const owned of ownedList) {
          const liveEval = getCachedLiveEval(owned, sheetW);
          const val = getGradeValue(liveEval.grade);
          if (val > highestVal) {
            highestVal = val;
            bestGrade = liveEval.grade;
            bestOwnedEval = liveEval;
          }
        }
        if (highestVal >= 85) {
          status = 'ready';
        } else {
          status = 'suboptimal';
        }

        if (bestOwnedEval) {
          const activeSheetW = bestOwnedEval.sheetWeapon || sheetW;
          bestGrade = formatRollDisplayGrade({
            activeGrade: bestOwnedEval.grade,
            potentialGrade: bestOwnedEval.potentialGrade,
            gradeDisplayMode: contentState.aegisGradeDisplayMode,
            twoTier: contentState.aegisTwoTier,
            archetypeTier: activeSheetW?.tier,
          }).displayGrade;
        }
      }
    } else {
      status = 'missing';
    }

    if (item.priority === 'high') { highTotal++; if (status === 'ready') highReady++; }
    else if (item.priority === 'medium') { medTotal++; if (status === 'ready') medReady++; }
    else if (item.priority === 'low') { lowTotal++; if (status === 'ready') lowReady++; }
    else if (item.priority === 'niche') { nicheTotal++; if (status === 'ready') nicheReady++; }

    if (status === 'ready') readyCount++;
    else if (status === 'suboptimal') suboptimalCount++;
    else missingCount++;

    const isArmor = isShoppingItemArmor(item);
    const isExotic = isShoppingItemExotic(item);

    if (contentState.shoppingTypeFilter === 'weapon' && isArmor) continue;
    if (contentState.shoppingTypeFilter === 'armor' && !isArmor) continue;

    if (contentState.shoppingRarityFilter === 'legendary' && isExotic) continue;
    if (contentState.shoppingRarityFilter === 'exotic' && !isExotic) continue;

    if (contentState.shoppingPriorityFilter !== 'all' && item.priority !== contentState.shoppingPriorityFilter) continue;
    if (contentState.shoppingStatusFilter !== 'all' && status !== contentState.shoppingStatusFilter) continue;

    if (filterText) {
      const matchName = item.name.toLowerCase().includes(filterText);
      const matchRole = item.role.toLowerCase().includes(filterText);
      const matchSource = item.source.toLowerCase().includes(filterText);
      const matchPerks = item.column1.toLowerCase().includes(filterText) || item.column2.toLowerCase().includes(filterText);
      const matchAlts = item.alternatives.some(a => a.toLowerCase().includes(filterText));
      if (!matchName && !matchRole && !matchSource && !matchPerks && !matchAlts) continue;
    }

    evaluatedList.push({
      item,
      status,
      bestGrade,
      ownedCount: ownedList.length
    });
  }

  const totalItemsCount = allItems.length;
  const readyPct = totalItemsCount > 0 ? Math.round((readyCount / totalItemsCount) * 100) : 0;

  let html = `
    <div class="aegis-shopping-audit-header">
      <div class="aegis-audit-title-row">
        <span class="aegis-audit-title">${t('shoppingCompletion')}:</span>
        <span class="aegis-audit-pct">${readyPct}% (${readyCount}/${totalItemsCount})</span>
      </div>
      <div class="aegis-audit-priority-pills">
        <span class="aegis-audit-pill pill-high" title="${t('priorityHigh')}">${t('filterPriorityHigh')}: <strong>${highReady}/${highTotal}</strong></span>
        <span class="aegis-audit-pill pill-med" title="${t('priorityMedium')}">${t('filterPriorityMedium')}: <strong>${medReady}/${medTotal}</strong></span>
        <span class="aegis-audit-pill pill-low" title="${t('priorityLow')}">${t('filterPriorityLow')}: <strong>${lowReady}/${lowTotal}</strong></span>
        <span class="aegis-audit-pill pill-niche" title="${t('priorityNiche')}">${t('filterPriorityNiche')}: <strong>${nicheReady}/${nicheTotal}</strong></span>
      </div>
    </div>
  `;

  if (evaluatedList.length === 0) {
    html += `
      <div class="aegis-explorer-empty aegis-shopping-empty">
        ${t('shoppingNoFilterMatches')}
      </div>
    `;
    resultsContainer.innerHTML = html;
    return;
  }

  const entryByNorm = new Map<string, { item: AegisShoppingItem; isArmor: boolean }>();

  for (const entry of evaluatedList) {
    const { item, status, bestGrade, ownedCount } = entry;
    const isArmor = isShoppingItemArmor(item);
    const normItemName = normName(item.name);
    const isExpanded = expandedShoppingCards.has(normItemName);
    entryByNorm.set(normItemName, { item, isArmor });

    const priKey = `priority${item.priority.charAt(0).toUpperCase() + item.priority.slice(1)}` as any;
    const priLabel = t(priKey) || (item.priority === 'low' ? 'Rare' : item.priority.toUpperCase());

    let statusBadgeHtml = '';
    if (status === 'ready') {
      statusBadgeHtml = isArmor || !bestGrade
        ? `<span class="aegis-status-pill status-ready">${t('statusReady')}</span>`
        : `<span class="aegis-status-pill status-ready">${t('statusReady')} (${bestGrade})</span>`;
    } else if (status === 'suboptimal') {
      statusBadgeHtml = isArmor || !bestGrade
        ? `<span class="aegis-status-pill status-suboptimal">${t('statusSuboptimal')}</span>`
        : `<span class="aegis-status-pill status-suboptimal">${t('statusSuboptimal')} (${bestGrade})</span>`;
    } else {
      statusBadgeHtml = `<span class="aegis-status-pill status-missing">${t('statusMissing')}</span>`;
    }

    const ownedBadgeHtml = ownedCount > 0
      ? `<span class="aegis-shopping-vault-count-tag">${t('countInVault', { count: ownedCount })}</span>`
      : '';

    const expandedContentHtml = isExpanded
      ? renderShoppingCardBodyHtml(item, isArmor, db, getCachedLiveEval)
      : '';

    html += `
      <div class="aegis-shopping-card status-${status} priority-${item.priority} ${isExpanded ? 'expanded' : ''}" data-shopping-name="${item.name.replace(/"/g, '&quot;')}">
        <div class="aegis-shopping-card-header">
          <div class="aegis-shopping-title-group">
            <div class="aegis-shopping-title-row">
              <span class="aegis-shopping-chevron">${isExpanded ? '▼' : '▶'}</span>
              <span class="aegis-shopping-item-name">${renderLocalizedName('weapon', item.name)}</span>
              <span class="aegis-shopping-role-tag">${getLocalizedRole(item.role)}</span>
            </div>
          </div>
          <div class="aegis-shopping-status-group">
            ${ownedBadgeHtml}
            <span class="aegis-priority-pill aegis-pill-${item.priority}">${priLabel}</span>
            ${statusBadgeHtml}
          </div>
        </div>
        ${expandedContentHtml}
      </div>
    `;
  }

  resultsContainer.innerHTML = html;
  resultsContainer.scrollTop = savedScrollTop;
  refreshLocalizedNames(resultsContainer);

  // Bind body events for any cards rendered expanded on initial pass
  bindShoppingCardBodyEvents(resultsContainer, db, callbacks);

  // Bind Shopping List Card click listeners for in-place lazy expand/collapse
  resultsContainer.querySelectorAll('.aegis-shopping-card').forEach(card => {
    const itemName = card.getAttribute('data-shopping-name');
    if (!itemName) return;
    const norm = normName(itemName);

    card.querySelector('.aegis-shopping-card-header')?.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (target.closest('.aegis-shopping-card-actions') || target.closest('button') || target.closest('a')) return;
      const entry = entryByNorm.get(norm);
      if (!entry) return;
      const chevron = card.querySelector('.aegis-shopping-chevron');

      if (expandedShoppingCards.has(norm)) {
        expandedShoppingCards.delete(norm);
        card.classList.remove('expanded');
        if (chevron) chevron.textContent = '▶';
        card.querySelector('.aegis-shopping-card-body')?.remove();
        hideTooltip();
      } else {
        expandedShoppingCards.add(norm);
        card.classList.add('expanded');
        if (chevron) chevron.textContent = '▼';
        const wrapper = document.createElement('div');
        wrapper.innerHTML = renderShoppingCardBodyHtml(entry.item, entry.isArmor, db, getCachedLiveEval);
        const bodyEl = wrapper.firstElementChild as HTMLElement | null;
        if (bodyEl) {
          card.appendChild(bodyEl);
          refreshLocalizedNames(bodyEl);
          bindShoppingCardBodyEvents(bodyEl, db, callbacks);
        }
      }
    });
  });
}
