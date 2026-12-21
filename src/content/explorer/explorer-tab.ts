import { t, getLocalizedCategory, getLocalizedElement, getLocalizedFrame } from '../../i18n';
import { getLocalizedWeaponName } from '../../hash-translator';
import { AegisSheetDatabase, AegisSheetWeapon } from '../../types';
import { AMMO_TYPE_MAP, normName } from '../normalize';
import { contentState } from '../state';

export function updateProgressIndicator() {
  let totalWeaponsCount = 0;
  let completedWeaponsCount = 0;
  if (contentState.aegisSheetDb && contentState.aegisSheetDb.weapons) {
    const uniqueWeapons = new Set<string>();
    for (const w of Object.values(contentState.aegisSheetDb.weapons)) {
      uniqueWeapons.add(w.name);
    }
    totalWeaponsCount = uniqueWeapons.size;
    for (const name of uniqueWeapons) {
      if (contentState.completedWeapons[name.toLowerCase().trim()]) {
        completedWeaponsCount++;
      }
    }
  }
  const progressText = document.querySelector('.aegis-explorer-progress-text');
  const progressBar = document.querySelector('.aegis-explorer-progress-bar') as HTMLElement;
  if (progressText && progressBar) {
    const pct = totalWeaponsCount > 0 ? Math.round((completedWeaponsCount / totalWeaponsCount) * 100) : 0;
    progressText.textContent = t('completedProgress', { count: completedWeaponsCount, total: totalWeaponsCount, pct });
    progressBar.style.width = `${pct}%`;
  }
}

let currentExplorerMatches: { weapon: AegisSheetWeapon; category: string }[] = [];
let renderedExplorerCount = 0;
const EXPLORER_CHUNK_SIZE = 40;

export function renderExplorerRowHtml(m: { weapon: AegisSheetWeapon; category: string }): string {
  const w = m.weapon;
  const norm = normName(w.name);
  const isCompleted = !!contentState.completedWeapons[norm];
  const completedClass = isCompleted ? 'completed' : '';

  const tierLetter = w.tier ? w.tier.charAt(0).toLowerCase() : '';
  const tierClass = `aegis-tier-${tierLetter}`;
  const rankLabel = w.rank ? (w.rank === '1' ? t('bestInClass') : `#${w.rank}`) : '-';

  const baseName = norm.replace(/\s*\([^)]+\)\s*$/, '').trim();
  const weaponHash = contentState.nameToHash[norm] || contentState.nameToHash[baseName];

  const localizedName = getLocalizedWeaponName(w.name);
  const displayTitle = localizedName !== w.name ? `${localizedName} <span class="aegis-explorer-subname">(${w.name})</span>` : w.name;

  let destinyReportBtnHtml = '';
  if (weaponHash) {
    destinyReportBtnHtml = `<a class="aegis-action-btn aegis-btn-report" href="https://destiny.report/w/${weaponHash}" target="_blank" rel="noopener noreferrer">Destiny.Report ↗</a>`;
  } else {
    destinyReportBtnHtml = `<button class="aegis-action-btn aegis-btn-disabled" title="${t('destinyReportUnknownIdTitle')}" disabled>${t('destinyReportUnknownId')}</button>`;
  }

  const isChasing = !!contentState.chaseList[norm];
  const chaseText = isChasing ? t('removeChase') : t('addChase');
  const chaseClass = isChasing ? 'aegis-btn-chase-active' : '';

  const localizedEnergy = getLocalizedElement(w.energy);
  const localizedFrame = getLocalizedFrame(w.frame);
  const localizedCat = getLocalizedCategory(m.category);

  return `
    <div class="aegis-explorer-row ${completedClass}" data-weapon-name="${w.name.replace(/"/g, '&quot;')}">
      <div class="aegis-explorer-row-header">
        <label class="aegis-checklist-toggle" title="${t('chaseMarkCompleted')}">
          <input type="checkbox" class="aegis-checklist-checkbox" ${isCompleted ? 'checked' : ''} />
        </label>
        <span class="aegis-explorer-row-name">${displayTitle}</span>
        <div class="aegis-explorer-row-badges">
          <span class="aegis-explorer-row-badge ${tierClass}">${w.tier || 'F'}</span>
          <span class="aegis-explorer-row-rank">${rankLabel}</span>
        </div>
      </div>
      <div class="aegis-explorer-row-details">
        <span class="aegis-explorer-row-meta">${localizedEnergy} / ${localizedFrame}</span>
        <span class="aegis-explorer-row-cat">${localizedCat}</span>
        ${w.source ? `<div class="aegis-explorer-row-source"><span class="aegis-explorer-row-source-label">${t('source')}:</span> ${w.source}</div>` : ''}
      </div>
      ${w.notes ? `<div class="aegis-explorer-row-notes">${w.notes}</div>` : ''}
      <div class="aegis-explorer-row-actions">
        <button class="aegis-action-btn aegis-btn-highlight" data-action="filter-vault">${t('filterInVault')}</button>
        <button class="aegis-action-btn aegis-btn-chase ${chaseClass}" data-action="chase-weapon">${chaseText}</button>
        ${destinyReportBtnHtml}
      </div>
    </div>
  `;
}

export function renderNextExplorerChunk(): boolean {
  const resultsContainer = document.querySelector('.aegis-explorer-results') as HTMLElement;
  if (!resultsContainer || renderedExplorerCount >= currentExplorerMatches.length) return false;

  const nextSlice = currentExplorerMatches.slice(renderedExplorerCount, renderedExplorerCount + EXPLORER_CHUNK_SIZE);
  if (nextSlice.length === 0) return false;

  let chunkHtml = '';
  for (const m of nextSlice) {
    chunkHtml += renderExplorerRowHtml(m);
  }

  const temp = document.createElement('div');
  temp.innerHTML = chunkHtml;
  while (temp.firstChild) {
    resultsContainer.appendChild(temp.firstChild);
  }
  renderedExplorerCount += nextSlice.length;
  return true;
}

export function renderExplorerTab(
  resultsContainer: HTMLElement,
  savedScrollTop: number,
  db: AegisSheetDatabase
) {
  updateProgressIndicator();

  const activeDb = (contentState.aegisMode === 'pvp' ? contentState.aegisSheetDbPvP : contentState.aegisSheetDbPvE) || db;
  const searchInput = document.querySelector('.aegis-explorer-search-input') as HTMLInputElement;
  const catInput = document.querySelector('.aegis-explorer-category-input') as HTMLInputElement;
  const frameInput = document.querySelector('.aegis-explorer-frame-input') as HTMLInputElement;
  const elementInput = document.querySelector('.aegis-explorer-element-input') as HTMLInputElement;
  const ammoInput = document.querySelector('.aegis-explorer-ammo-input') as HTMLInputElement;
  const sourceInput = document.querySelector('.aegis-explorer-source-input') as HTMLInputElement;
  const hideCompletedCheckbox = document.querySelector('.aegis-explorer-hide-completed') as HTMLInputElement | null;

  const query = searchInput ? searchInput.value.toLowerCase().trim() : '';
  const selectedCat = catInput ? catInput.value.toLowerCase().trim() : '';
  const selectedFrame = frameInput ? frameInput.value.toLowerCase().trim() : '';
  const selectedElement = elementInput ? elementInput.value.toLowerCase().trim() : '';
  const selectedAmmo = ammoInput ? ammoInput.value.toLowerCase().trim() : '';
  const selectedSource = sourceInput ? sourceInput.value.toLowerCase().trim() : '';
  const hideCompleted = hideCompletedCheckbox ? hideCompletedCheckbox.checked : false;

  const matches: { weapon: AegisSheetWeapon; category: string }[] = [];

  if (activeDb?.categories) {
    for (const [cat, list] of Object.entries(activeDb.categories)) {
      if (selectedCat && !cat.toLowerCase().includes(selectedCat)) continue;
      const weaponAmmo = AMMO_TYPE_MAP[cat] || 'Other';
      if (selectedAmmo && !weaponAmmo.toLowerCase().includes(selectedAmmo)) continue;

      for (const w of list) {
        const wNorm = w.name.toLowerCase().trim();
        if (hideCompleted && contentState.completedWeapons[wNorm]) continue;
        if (selectedFrame && !w.frame.toLowerCase().includes(selectedFrame)) continue;
        if (selectedElement && !w.energy.toLowerCase().includes(selectedElement)) continue;
        if (selectedSource && (!w.source || !w.source.toLowerCase().includes(selectedSource))) continue;
        if (query) {
          const localizedName = getLocalizedWeaponName(w.name);
          const nameMatch = w.name.toLowerCase().includes(query) || localizedName.toLowerCase().includes(query);
          const notesMatch = w.notes.toLowerCase().includes(query);
          const frameMatch = w.frame.toLowerCase().includes(query);
          const sourceMatch = w.source ? w.source.toLowerCase().includes(query) : false;
          const perksMatch = (w.perk1 + ' ' + w.perk2).toLowerCase().includes(query);
          if (!nameMatch && !notesMatch && !frameMatch && !sourceMatch && !perksMatch) continue;
        }
        matches.push({ weapon: w, category: cat });
      }
    }
  }

  matches.sort((a, b) => {
    if (a.category !== b.category) {
      return a.category.localeCompare(b.category);
    }
    const rA = parseInt(a.weapon.rank, 10);
    const rB = parseInt(b.weapon.rank, 10);
    return (isNaN(rA) ? 999 : rA) - (isNaN(rB) ? 999 : rB);
  });

  if (matches.length === 0) {
    currentExplorerMatches = [];
    renderedExplorerCount = 0;
    resultsContainer.innerHTML = `<div class="aegis-explorer-empty">${t('noMatchingWeapons')}</div>`;
    return;
  }

  currentExplorerMatches = matches;
  renderedExplorerCount = 0;
  resultsContainer.innerHTML = '';
  renderNextExplorerChunk();
  resultsContainer.scrollTop = savedScrollTop;
}
