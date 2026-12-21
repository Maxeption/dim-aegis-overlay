import { safeSetInnerHTML } from '../../dom-utils';
import { t } from '../../i18n';
import { AegisChaseItem, AegisSheetDatabase, AegisSheetWeapon } from '../../types';
import { addDiagnosticLog } from '../diagnostics';
import { triggerDimSearchForIds } from '../dim-search';
import { getManifestWeapon, getManifestWeaponList, isManifestLoaded, isManifestLoading, loadManifestWeapons } from '../manifest-weapons';
import { cleanPerkName, cleanPerkNameForMatch, isPerkMatch, normName, parseRecommendations } from '../normalize';
import { contentState, expandedChaseWeapons, failedWeaponRequests, OwnedItem, ownedItemsMap, requestedWeapons } from '../state';
import { updateProgressIndicator } from './explorer-tab';

let activeChaseDocClick: ((e: MouseEvent) => void) | null = null;

export function cleanupChaseSearchListener(): void {
  if (activeChaseDocClick) {
    document.removeEventListener('click', activeChaseDocClick);
    activeChaseDocClick = null;
  }
}

export function createChaseItem(
  name: string,
  sheetW?: AegisSheetWeapon | null,
  manifestW?: ReturnType<typeof getManifestWeapon>
): AegisChaseItem {
  const perk1s = sheetW ? parseRecommendations(sheetW.perk1) : (manifestW?.perkColumns?.[0] || []);
  const perk2s = sheetW ? parseRecommendations(sheetW.perk2) : (manifestW?.perkColumns?.[1] || []);
  return {
    name,
    barrel: '',
    mag: '',
    perk1: perk1s[0] || (manifestW?.perkColumns?.[0]?.[0] || ''),
    perk1Alt1: '',
    perk1Alt2: '',
    perk2: perk2s[0] || (manifestW?.perkColumns?.[1]?.[0] || ''),
    perk2Alt1: '',
    perk2Alt2: '',
    origin: '',
    itemHash: manifestW?.hash,
    icon: manifestW?.icon,
    damageType: manifestW?.damageType || sheetW?.energy,
    damageIcon: manifestW?.damageIcon,
    archetype: manifestW?.archetype || sheetW?.frame,
    typeName: manifestW?.typeName,
    source: manifestW?.sourceName || sheetW?.source,
  };
}

export function indexOwnedItemsByName(ownedItems: Iterable<OwnedItem>): Map<string, OwnedItem[]> {
  const index = new Map<string, OwnedItem[]>();
  for (const oi of ownedItems) {
    const key = normName(oi.name);
    let bucket = index.get(key);
    if (!bucket) {
      bucket = [];
      index.set(key, bucket);
    }
    bucket.push(oi);
  }
  return index;
}

export function buildSelectHtml(currentValue: string, recommendedList: string[], globalSet: Set<string>) {
  const cleanRecs = recommendedList.map(r => r.toLowerCase().trim()).filter(Boolean);
  const otherOptions = Array.from(globalSet)
    .filter(o => o && !cleanRecs.includes(o.toLowerCase().trim()))
    .sort((a, b) => a.localeCompare(b));

  let html = `<option value="">${t('chaseAnyOption')}</option>`;

  if (recommendedList.length > 0) {
    html += `
      <optgroup label="${t('chaseRecommendedPerksGroup')}">
        ${recommendedList.map(r => `<option value="${r.replace(/"/g, '&quot;')}" ${currentValue === r ? 'selected' : ''}>★ ${r}</option>`).join('')}
      </optgroup>
    `;
  }

  if (otherOptions.length > 0) {
    html += `
      <optgroup label="${t('chaseAllPerksGroup')}">
        ${otherOptions.map(o => `<option value="${o.replace(/"/g, '&quot;')}" ${currentValue === o ? 'selected' : ''}>${o}</option>`).join('')}
      </optgroup>
    `;
  }

  return html;
}

export function bindChaseSearchEvents(onRerender: () => void) {
  cleanupChaseSearchListener();
  const searchInput = document.querySelector('.aegis-chase-search-input') as HTMLInputElement | null;
  const dropdown = document.querySelector('.aegis-chase-search-dropdown') as HTMLElement | null;
  if (!searchInput || !dropdown) return;

  if (contentState.currentChaseSearchQuery) {
    searchInput.value = contentState.currentChaseSearchQuery;
  }

  const performSearch = () => {
    const q = searchInput.value.toLowerCase().trim();
    contentState.currentChaseSearchQuery = searchInput.value;
    if (!q || q.length < 2) {
      dropdown.classList.add('hidden');
      dropdown.innerHTML = '';
      return;
    }

    let matchedWeapons: {
      name: string;
      hash?: number;
      icon?: string;
      damageType?: string;
      damageIcon?: string;
      archetype?: string;
      typeName?: string;
      source?: string;
      isCraftable?: boolean;
    }[] = [];

    const manifestWeaponList = getManifestWeaponList();
    if (manifestWeaponList.length > 0) {
      const seen = new Set<string>();
      matchedWeapons = manifestWeaponList
        .filter(w => {
          if (!w.name) return false;
          const n = w.name.toLowerCase();
          const matches = n.includes(q) || (w.archetype && w.archetype.toLowerCase().includes(q)) || (w.typeName && w.typeName.toLowerCase().includes(q));
          if (!matches) return false;
          if (seen.has(n)) return false;
          seen.add(n);
          return true;
        })
        .slice(0, 20)
        .map(w => ({
          name: w.name,
          hash: w.hash,
          icon: w.icon,
          damageType: w.damageType,
          damageIcon: w.damageIcon,
          archetype: w.archetype,
          typeName: w.typeName,
          source: w.sourceName || undefined,
          isCraftable: w.isCraftable,
        }));
    } else {
      const activeSheetDb = (contentState.aegisMode === 'pvp' ? contentState.aegisSheetDbPvP : contentState.aegisSheetDbPvE) || contentState.aegisSheetDb;
      if (activeSheetDb?.weapons) {
        matchedWeapons = Object.values(activeSheetDb.weapons)
          .filter(w => w.name.toLowerCase().includes(q))
          .slice(0, 20)
          .map(w => ({
            name: w.name,
            archetype: w.frame,
            damageType: w.energy,
            source: w.source,
          }));
      }
    }

    if (matchedWeapons.length === 0) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'aegis-chase-search-empty';
      emptyEl.textContent = t('chaseNoSearchMatches', { query: searchInput.value.trim() });
      dropdown.replaceChildren(emptyEl);
      dropdown.classList.remove('hidden');
      return;
    }

    const itemsHtml = matchedWeapons.map(w => {
      const isAlreadyTracked = !!contentState.chaseList[normName(w.name)];
      const escapedName = w.name.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      return `
        <div class="aegis-chase-search-item ${isAlreadyTracked ? 'already-tracked' : ''}" data-weapon-name="${escapedName}">
          ${w.icon ? `<img src="${w.icon}" class="aegis-search-item-thumb" />` : ''}
          <div class="aegis-search-item-text">
            <div class="aegis-search-item-title">
              <span>${escapedName}</span>
              ${w.damageIcon ? `<img src="${w.damageIcon}" class="aegis-search-item-elem" />` : ''}
              ${w.isCraftable ? `<span class="aegis-search-craftable-badge">${t('chaseCraftable')}</span>` : ''}
            </div>
            <div class="aegis-search-item-subtitle">
              ${w.damageType || ''} ${w.archetype || w.typeName || ''} ${w.source ? `• ${w.source}` : ''}
            </div>
          </div>
          <button class="aegis-search-add-btn" type="button" data-weapon-name="${escapedName}">
            ${isAlreadyTracked ? t('chaseInList') : t('chaseAddRoll')}
          </button>
        </div>
      `;
    }).join('');

    safeSetInnerHTML(dropdown, itemsHtml);
    dropdown.classList.remove('hidden');
  };

  searchInput.addEventListener('input', performSearch);
  searchInput.addEventListener('focus', () => {
    if (searchInput.value.trim().length >= 2) performSearch();
  });

  // Prevent mousedown on dropdown from blurring the search input
  dropdown.addEventListener('mousedown', (e) => {
    e.preventDefault();
  });

  // Direct delegation for clicks anywhere on item or add button
  dropdown.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const itemEl = target.closest('.aegis-chase-search-item') as HTMLElement | null;
    if (!itemEl) return;
    e.stopPropagation();

    const wName = itemEl.getAttribute('data-weapon-name');
    if (!wName) return;
    const norm = normName(wName);
    const manifestW = getManifestWeapon(norm);
    const activeSheetDb = (contentState.aegisMode === 'pvp' ? contentState.aegisSheetDbPvP : contentState.aegisSheetDbPvE) || contentState.aegisSheetDb;
    const sheetW = activeSheetDb?.weapons?.[norm] || contentState.aegisSheetDbPvE?.weapons?.[norm] || contentState.aegisSheetDbPvP?.weapons?.[norm];

    contentState.chaseList[norm] = createChaseItem(wName, sheetW, manifestW);

    chrome.storage.local.set({ aegisChaseList: contentState.chaseList });
    expandedChaseWeapons.add(norm);
    contentState.currentChaseSearchQuery = '';
    dropdown.classList.add('hidden');
    searchInput.value = '';
    onRerender();
  });

  const onDocClick = (e: MouseEvent) => {
    if (!dropdown.isConnected) {
      cleanupChaseSearchListener();
      return;
    }
    if (!dropdown.contains(e.target as Node) && e.target !== searchInput) {
      dropdown.classList.add('hidden');
    }
  };
  activeChaseDocClick = onDocClick;
  document.addEventListener('click', onDocClick);
}

export function bindChaseItemEvents(onRerender: () => void) {
  const chaseRows = document.querySelectorAll('.aegis-chase-row');
  chaseRows.forEach(row => {
    const name = row.getAttribute('data-weapon-name');
    if (!name) return;
    const norm = normName(name);

    row.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (target.closest('.aegis-chase-select') || target.closest('[data-action="delete-chase"]') || target.closest('[data-action="highlight-matching"]') || target.closest('.aegis-checklist-toggle')) {
        return;
      }
      const currentlyExpanded = row.classList.toggle('expanded');
      if (currentlyExpanded) {
        expandedChaseWeapons.add(norm);
      } else {
        expandedChaseWeapons.delete(norm);
      }
    });

    const checkbox = row.querySelector('.aegis-chase-completed-checkbox') as HTMLInputElement;
    if (checkbox) {
      checkbox.addEventListener('click', (e) => {
        e.stopPropagation();
      });
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) {
          contentState.completedWeapons[norm] = true;
          row.classList.add('completed');
        } else {
          delete contentState.completedWeapons[norm];
          row.classList.remove('completed');
        }
        chrome.storage.local.set({ aegisCompletedWeapons: contentState.completedWeapons });
        updateProgressIndicator();
        onRerender();
      });
    }

    const deleteBtn = row.querySelector('[data-action="delete-chase"]');
    deleteBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      delete contentState.chaseList[norm];
      chrome.storage.local.set({ aegisChaseList: contentState.chaseList });
      onRerender();
    });

    const highlightBtn = row.querySelector('[data-action="highlight-matching"]');
    highlightBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      const idsAttr = highlightBtn.getAttribute('data-ids') || '';
      const ids = idsAttr.split(',').filter(Boolean);
      if (ids.length > 0) {
        triggerDimSearchForIds(ids);
      }
    });

    const selects = row.querySelectorAll('.aegis-chase-select');
    selects.forEach(select => {
      select.addEventListener('change', () => {
        const type = select.getAttribute('data-type') as 'barrel' | 'mag' | 'perk1' | 'perk1Alt1' | 'perk1Alt2' | 'perk2' | 'perk2Alt1' | 'perk2Alt2' | 'origin';
        const val = (select as HTMLSelectElement).value;
        if (contentState.chaseList[norm] && type) {
          contentState.chaseList[norm][type] = val;
          chrome.storage.local.set({ aegisChaseList: contentState.chaseList });
          onRerender();
        }
      });
    });
  });
}

export function renderChaseTab(
  resultsContainer: HTMLElement,
  savedScrollTop: number,
  db: AegisSheetDatabase,
  callbacks: { onRerender: () => void }
) {
  updateProgressIndicator();
  let html = '';
  const items = Object.values(contentState.chaseList).sort((a, b) => a.name.localeCompare(b.name));
  const completedCount = items.filter(i => contentState.completedWeapons[normName(i.name)]).length;

  // Trigger background manifest preload if not loaded yet
  if (!isManifestLoaded() && !isManifestLoading()) {
    loadManifestWeapons().then(() => {
      const activeSearch = document.querySelector('.aegis-chase-search-input') as HTMLInputElement | null;
      if (activeSearch && activeSearch.value.trim().length >= 2) {
        activeSearch.dispatchEvent(new Event('input'));
      }
    });
  }

  // 1. Search & Add Bar Header (Full Width)
  html += `
    <div class="aegis-chase-header-bar">
      <div class="aegis-chase-search-wrapper">
        <input type="text" class="aegis-chase-search-input" placeholder="${t('chaseSearchPlaceholder')}" autocomplete="off" />
        <div class="aegis-chase-search-dropdown hidden"></div>
      </div>
      <div class="aegis-chase-stats-row">
        <span class="aegis-chase-count-badge">${t('chaseTrackedCount', { count: items.length })}</span>
        <span class="aegis-chase-count-badge count-completed">${t('chaseCompletedCount', { count: completedCount })}</span>
      </div>
    </div>
  `;

  if (items.length === 0) {
    html += `
      <div class="aegis-explorer-empty aegis-chase-empty">
        <div class="aegis-chase-empty-title">${t('chaseEmptyTitle')}</div>
        ${t('chaseEmptyHint')}
      </div>
    `;
    resultsContainer.innerHTML = html;
    resultsContainer.scrollTop = savedScrollTop;
    bindChaseSearchEvents(callbacks.onRerender);
    return;
  }

  const pendingManifestRequests: string[] = [];
  const ownedByNormName = indexOwnedItemsByName(ownedItemsMap.values());

  for (const item of items) {
    try {
      const norm = normName(item.name);
      const w = db.weapons[norm];
      const manifestW = getManifestWeapon(norm, item.itemHash);
      const possiblePerks = contentState.weaponPossiblePerksCache[norm];

      // If neither manifestW has perkColumns nor possiblePerks is loaded, request from DIM's live manifest
      const hasManifestPerks = (manifestW?.perkColumns && manifestW.perkColumns[0]?.length > 0) || (possiblePerks && possiblePerks.isFromManifest);
      const lastFailure = failedWeaponRequests.get(norm) || 0;
      const canRetry = Date.now() - lastFailure >= 60_000;
      if (!hasManifestPerks && !requestedWeapons.has(norm) && canRetry) {
        pendingManifestRequests.push(norm);
      }

      const iconUrl = manifestW?.icon || item.icon || '';
      const damageIconUrl = manifestW?.damageIcon || item.damageIcon || '';
      const damageType = manifestW?.damageType || item.damageType || w?.energy || '';
      const archetype = manifestW?.archetype || item.archetype || w?.frame || '';
      const rpm = manifestW?.rpm || '';
      const isCraftable = manifestW?.isCraftable || false;
      const sourceStr = item.source || manifestW?.sourceName || w?.source || t('chaseUnknownSource');

      const barrels = w ? parseRecommendations(w.barrel) : [];
      const mags = w ? parseRecommendations(w.mag) : [];
      const perk1s = w ? parseRecommendations(w.perk1) : [];
      const perk2s = w ? parseRecommendations(w.perk2) : [];
      const origins = w ? parseRecommendations(w.origin) : [];

      // Col 3 & Col 4 perk pools from both manifest sources
      const col3Perks = (manifestW?.perkColumns?.[0] && manifestW.perkColumns[0].length > 0)
        ? manifestW.perkColumns[0]
        : (possiblePerks?.perk1s || []);
      const col4Perks = (manifestW?.perkColumns?.[1] && manifestW.perkColumns[1].length > 0)
        ? manifestW.perkColumns[1]
        : (possiblePerks?.perk2s || []);
      const allBarrels = (manifestW?.barrels && manifestW.barrels.length > 0)
        ? manifestW.barrels
        : (possiblePerks?.barrels || manifestW?.perks || []);
      const allMags = (manifestW?.magazines && manifestW.magazines.length > 0)
        ? manifestW.magazines
        : (possiblePerks?.mags || manifestW?.perks || []);
      const allOrigins = (manifestW?.origins && manifestW.origins.length > 0)
        ? manifestW.origins
        : (possiblePerks?.origins || []);

      // Column 3 perks set
      const perk1sSet = new Set([...col3Perks, ...perk1s, ...(item.perk1 ? [item.perk1] : [])]);
      const perk1Alt1Set = new Set([...col3Perks, ...perk1s, ...(item.perk1Alt1 ? [item.perk1Alt1] : [])]);
      const perk1Alt2Set = new Set([...col3Perks, ...perk1s, ...(item.perk1Alt2 ? [item.perk1Alt2] : [])]);

      // Column 4 perks set
      const perk2sSet = new Set([...col4Perks, ...perk2s, ...(item.perk2 ? [item.perk2] : [])]);
      const perk2Alt1Set = new Set([...col4Perks, ...perk2s, ...(item.perk2Alt1 ? [item.perk2Alt1] : [])]);
      const perk2Alt2Set = new Set([...col4Perks, ...perk2s, ...(item.perk2Alt2 ? [item.perk2Alt2] : [])]);

      // Barrels, Mags, Origins
      const barrelsSet = new Set([...barrels, ...allBarrels, ...(item.barrel ? [item.barrel] : [])]);
      const magsSet = new Set([...mags, ...allMags, ...(item.mag ? [item.mag] : [])]);
      const originsSet = new Set([...origins, ...allOrigins, ...(item.origin ? [item.origin] : [])]);

      // Look up owned matching weapons from pre-built index
      const owned = ownedByNormName.get(norm) || [];
      const matches: string[] = [];

      for (const oi of owned) {
        let match = true;
        const failedSelections: string[] = [];

        const checkPerkMatch = (selectedPerk: string | undefined, label: string) => {
          if (!selectedPerk) return true;
          const pNorm = selectedPerk.toLowerCase().trim();
          const clean = cleanPerkName(selectedPerk);
          const targetHash = contentState.perkNameToHash[pNorm] ?? contentState.perkNameToHash[clean];
          if (targetHash !== undefined) {
            const hashMatch = oi.perkHashes.some(hash =>
              hash === targetHash || contentState.enhancedToNormalMap[hash] === targetHash
            );
            if (hashMatch) return true;
          }
          const selectedMatchName = cleanPerkNameForMatch(selectedPerk);
          const nameMatch = oi.perkNames.some(ownedPerk =>
            isPerkMatch(ownedPerk, selectedPerk) ||
            isPerkMatch(cleanPerkNameForMatch(ownedPerk), selectedMatchName)
          );
          if (!nameMatch) failedSelections.push(`${label}: ${selectedPerk}`);
          return nameMatch;
        };

        if (!checkPerkMatch(item.barrel, 'Barrel')) match = false;
        if (!checkPerkMatch(item.mag, 'Magazine')) match = false;
        if (!checkPerkMatch(item.perk1, 'Perk 1')) match = false;
        if (item.perk1Alt1 && !checkPerkMatch(item.perk1Alt1, 'Perk 1 (Slot B)')) match = false;
        if (item.perk1Alt2 && !checkPerkMatch(item.perk1Alt2, 'Perk 1 (Slot C)')) match = false;
        if (!checkPerkMatch(item.perk2, 'Perk 2')) match = false;
        if (item.perk2Alt1 && !checkPerkMatch(item.perk2Alt1, 'Perk 2 (Slot B)')) match = false;
        if (item.perk2Alt2 && !checkPerkMatch(item.perk2Alt2, 'Perk 2 (Slot C)')) match = false;
        if (item.origin && !checkPerkMatch(item.origin, 'Origin')) match = false;

        if (match) {
          matches.push(oi.instanceId);
        }
      }

      let statusHtml = '';
      let highlightBtnHtml = '';
      if (owned.length === 0) {
        statusHtml = `<span class="aegis-chase-status aegis-status-none">${t('notInInventory')}</span>`;
      } else if (matches.length > 0) {
        statusHtml = `<span class="aegis-chase-status aegis-status-match">${t('obtainedMatching', { count: matches.length })}</span>`;
        highlightBtnHtml = `<button class="aegis-action-btn aegis-btn-highlight" data-action="highlight-matching" data-ids="${matches.join(',')}">${t('highlightInVault')}</button>`;
      } else {
        statusHtml = `<span class="aegis-chase-status aegis-status-have-weapon">${t('haveWeaponWrongPerks')}</span>`;
      }

      const baseNameForReport = norm.replace(/\s*\([^)]+\)\s*$/, '').trim();
      const weaponHashForReport = manifestW?.hash || contentState.nameToHash[norm] || contentState.nameToHash[baseNameForReport] || item.itemHash;
      let destinyReportBtnHtml = '';
      if (weaponHashForReport) {
        destinyReportBtnHtml = `<a class="aegis-action-btn aegis-btn-report" href="https://destiny.report/w/${weaponHashForReport}" target="_blank" rel="noopener noreferrer">Destiny.Report ↗</a>`;
      }

      const isExpanded = expandedChaseWeapons.has(norm);
      const isCompleted = !!contentState.completedWeapons[norm];

      html += `
        <div class="aegis-chase-row ${isExpanded ? 'expanded' : ''} ${isCompleted ? 'completed' : ''}" data-weapon-name="${item.name.replace(/"/g, '&quot;')}">
          <div class="aegis-chase-row-header">
            <div class="aegis-chase-header-left">
              <span class="aegis-chase-chevron">▶</span>
              <label class="aegis-checklist-toggle" title="${t('chaseMarkCompleted')}">
                <input type="checkbox" class="aegis-chase-completed-checkbox" ${isCompleted ? 'checked' : ''} />
              </label>
              ${iconUrl ? `<img class="aegis-chase-weapon-icon" src="${iconUrl}" alt="${item.name}" loading="lazy" />` : ''}
              <div class="aegis-chase-title-group">
                <div class="aegis-chase-title-row">
                  <span class="aegis-chase-name">${item.name}</span>
                  ${damageIconUrl ? `<img class="aegis-chase-element-icon" src="${damageIconUrl}" title="${damageType}" />` : ''}
                  ${archetype ? `<span class="aegis-chase-pill pill-archetype">${archetype}</span>` : ''}
                  ${rpm ? `<span class="aegis-chase-pill pill-rpm">${rpm} RPM</span>` : ''}
                  ${isCraftable ? `<span class="aegis-chase-pill pill-craftable">${t('chaseCraftable')}</span>` : ''}
                </div>
                <div class="aegis-chase-meta">
                  ${t('source')}: ${sourceStr}
                </div>
              </div>
            </div>
            <div class="aegis-chase-header-actions">
              <button class="aegis-chase-delete" data-action="delete-chase" title="${t('chaseRemoveTitle')}">&times;</button>
            </div>
          </div>
          <div class="aegis-chase-selectors">
            <div class="aegis-chase-select-group">
              <label>${t('chaseBarrelSight')}</label>
              <select class="aegis-chase-select" data-type="barrel">
                ${buildSelectHtml(item.barrel, barrels, barrelsSet)}
              </select>
            </div>
            <div class="aegis-chase-select-group">
              <label>${t('chaseMagBattery')}</label>
              <select class="aegis-chase-select" data-type="mag">
                ${buildSelectHtml(item.mag, mags, magsSet)}
              </select>
            </div>

            <div class="aegis-chase-select-group">
              <label>${t('chasePerk1Primary')}</label>
              <select class="aegis-chase-select" data-type="perk1">
                ${buildSelectHtml(item.perk1, perk1s, perk1sSet)}
              </select>
            </div>
            <div class="aegis-chase-select-group">
              <label>${t('chasePerk2Primary')}</label>
              <select class="aegis-chase-select" data-type="perk2">
                ${buildSelectHtml(item.perk2, perk2s, perk2sSet)}
              </select>
            </div>

            <div class="aegis-chase-select-group">
              <label>${t('chasePerk1Alt1')}</label>
              <select class="aegis-chase-select" data-type="perk1Alt1">
                ${buildSelectHtml(item.perk1Alt1 || '', perk1s, perk1Alt1Set)}
              </select>
            </div>
            <div class="aegis-chase-select-group">
              <label>${t('chasePerk2Alt1')}</label>
              <select class="aegis-chase-select" data-type="perk2Alt1">
                ${buildSelectHtml(item.perk2Alt1 || '', perk2s, perk2Alt1Set)}
              </select>
            </div>

            <div class="aegis-chase-select-group">
              <label>${t('chasePerk1Alt2')}</label>
              <select class="aegis-chase-select" data-type="perk1Alt2">
                ${buildSelectHtml(item.perk1Alt2 || '', perk1s, perk1Alt2Set)}
              </select>
            </div>
            <div class="aegis-chase-select-group">
              <label>${t('chasePerk2Alt2')}</label>
              <select class="aegis-chase-select" data-type="perk2Alt2">
                ${buildSelectHtml(item.perk2Alt2 || '', perk2s, perk2Alt2Set)}
              </select>
            </div>

            <div class="aegis-chase-select-group span-2">
              <label>${t('chaseOriginTrait')}</label>
              <select class="aegis-chase-select" data-type="origin">
                ${buildSelectHtml(item.origin || '', origins, originsSet)}
              </select>
            </div>
          </div>
          <div class="aegis-chase-status-row">
            ${statusHtml}
            <div class="aegis-chase-actions">
              ${highlightBtnHtml}
              ${destinyReportBtnHtml}
            </div>
          </div>
        </div>
      `;
    } catch (e: any) {
      addDiagnosticLog(`Error processing chase item "${item?.name}": ${e.message}`);
    }
  }

  if (pendingManifestRequests.length > 0) {
    const registryEl = document.getElementById('aegis-global-perk-registry');
    if (registryEl) {
      const requestNames = [...new Set(pendingManifestRequests)];
      requestNames.forEach(name => requestedWeapons.add(name));
      registryEl.setAttribute('data-request-weapon-perks', JSON.stringify(requestNames));
    }
  }

  resultsContainer.innerHTML = html;
  resultsContainer.scrollTop = savedScrollTop;

  bindChaseSearchEvents(callbacks.onRerender);
  bindChaseItemEvents(callbacks.onRerender);
}
