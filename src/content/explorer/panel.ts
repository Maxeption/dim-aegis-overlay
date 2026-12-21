import { t } from '../../i18n';
import { addDiagnosticLog, diagnosticLogs } from '../diagnostics';
import { triggerDimSearch } from '../dim-search';
import { getManifestWeapon } from '../manifest-weapons';
import { normName } from '../normalize';
import { contentState } from '../state';
import { cleanupChaseSearchListener, createChaseItem, renderChaseTab } from './chase-tab';
import { populateComboboxMenu, populateFilters, populateFramesFilter, populateSourceFilter } from './combobox';
import { renderExplorerTab, renderNextExplorerChunk, updateProgressIndicator } from './explorer-tab';
import { renderShoppingTab } from './shopping-tab';

let showTooltipForElementHandler: (dataEl: HTMLElement, anchor: HTMLElement) => boolean = () => false;

export function setExplorerTooltipHandler(handler: (dataEl: HTMLElement, anchor: HTMLElement) => boolean) {
  showTooltipForElementHandler = handler;
}

export function getExplorerTitle(): string {
  if (contentState.aegisMode === 'pvp') return t('explorerTitlePvp') || 'Finnald Database Explorer';
  if (contentState.aegisMode === 'both') return t('explorerTitleDual') || 'Aegis & Finnald Database Explorer';
  return t('explorerTitle') || 'Aegis Database Explorer';
}

export function updateExplorerTitles() {
  const titleEl = document.querySelector('.aegis-explorer-title');
  if (titleEl) {
    titleEl.textContent = getExplorerTitle();
  }
  const tabEl = document.querySelector('.aegis-explorer-tab[data-tab="explorer"]');
  if (tabEl) {
    tabEl.textContent = getExplorerTitle();
  }
  const fabEl = document.querySelector('.aegis-fab') as HTMLElement | null;
  if (fabEl) {
    const author = contentState.aegisMode === 'pvp' ? 'Finnald' : (contentState.aegisMode === 'both' ? 'Aegis & Finnald' : 'Aegis');
    fabEl.title = t('openExplorerTitle', { author });
  }
}

export function renderResults() {
  const resultsContainer = document.querySelector('.aegis-explorer-results') as HTMLElement;
  if (!resultsContainer) return;
  const savedScrollTop = resultsContainer.scrollTop;

  const db = contentState.aegisSheetDb;
  addDiagnosticLog(`renderResults called. activeTab: "${contentState.activeTab}". Has db: ${!!db}. Weapons count: ${db ? Object.keys(db.weapons || {}).length : 0}. Items in chaseList: ${JSON.stringify(Object.keys(contentState.chaseList))}`);

  const panel = document.querySelector('.aegis-explorer-panel') as HTMLElement | null;
  const searchGroup = panel?.querySelector('.aegis-explorer-search-group') as HTMLElement | null;
  if (searchGroup) {
    searchGroup.style.display = contentState.activeTab === 'chase' ? 'none' : 'flex';
  }
  if (panel) {
    panel.classList.toggle('tab-shopping', contentState.activeTab === 'shopping');
    panel.classList.toggle('tab-chase', contentState.activeTab === 'chase');
    panel.classList.toggle('tab-explorer', contentState.activeTab === 'explorer');
  }

  if (contentState.activeTab !== 'chase') {
    cleanupChaseSearchListener();
  }

  if (!db || !db.weapons) {
    resultsContainer.innerHTML = `<div class="aegis-explorer-empty">${t('loadingDatabase')}</div>`;
    return;
  }

  try {
    if (contentState.activeTab === 'shopping') {
      renderShoppingTab(resultsContainer, savedScrollTop, db, {
        onRerender: renderResults,
        showTooltipForElement: showTooltipForElementHandler,
      });
      return;
    }

    if (contentState.activeTab === 'chase') {
      renderChaseTab(resultsContainer, savedScrollTop, db, {
        onRerender: renderResults,
      });
      return;
    }

    renderExplorerTab(resultsContainer, savedScrollTop, db);
  } catch (e: any) {
    addDiagnosticLog(`Error in renderResults: ${e.message}\n${e.stack}`);
    const container = document.querySelector('.aegis-explorer-results') as HTMLElement;
    if (container) {
      container.innerHTML = `<div class="aegis-explorer-empty">Error rendering: ${e.message}</div>`;
    }
  }
}

export interface ExplorerUiHandle {
  fab: HTMLElement;
  panel: HTMLElement;
  close: (event: MouseEvent) => void;
  escape: (event: KeyboardEvent) => void;
}

let explorerUi: ExplorerUiHandle | null = null;

export function getExplorerUi(): ExplorerUiHandle | null {
  return explorerUi;
}

export function initAegisExplorer() {
  if (!document.body || (explorerUi?.fab.isConnected && explorerUi.panel.isConnected)) return;
  if (explorerUi) {
    cleanupChaseSearchListener();
    document.removeEventListener('click', explorerUi.close);
    document.removeEventListener('keydown', explorerUi.escape, true);
  }
  document.querySelectorAll('.aegis-fab, .aegis-explorer-panel').forEach(element => element.remove());

  const author = contentState.aegisMode === 'pvp' ? 'Finnald' : (contentState.aegisMode === 'both' ? 'Aegis & Finnald' : 'Aegis');
  const fab = document.createElement('div');
  fab.className = 'aegis-fab';
  fab.title = t('openExplorerTitle', { author });
  fab.innerHTML = `
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#ffd700" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="11" cy="11" r="8"></circle>
      <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
    </svg>
  `;

  const panel = document.createElement('div');
  panel.className = 'aegis-explorer-panel';
  panel.innerHTML = `
    <div class="aegis-explorer-header">
      <span class="aegis-explorer-title">${getExplorerTitle()}</span>
      <div class="aegis-explorer-header-actions">
        <a href="https://ko-fi.com/dilligafm8" target="_blank" rel="noopener noreferrer" class="aegis-explorer-kofi-btn" title="${t('supportOnKofi')}">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M18 8h1a4 4 0 0 1 0 8h-1"></path>
            <path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"></path>
            <line x1="6" y1="1" x2="6" y2="4"></line>
            <line x1="10" y1="1" x2="10" y2="4"></line>
            <line x1="14" y1="1" x2="14" y2="4"></line>
          </svg>
          <span>Ko-fi</span>
        </a>
        <button class="aegis-explorer-close" title="${t('closeExplorer')}">&times;</button>
      </div>
    </div>
    <div class="aegis-explorer-tabs">
      <button class="aegis-explorer-tab active" data-tab="explorer">${getExplorerTitle()}</button>
      <button class="aegis-explorer-tab" data-tab="shopping">${t('shoppingList')}</button>
      <button class="aegis-explorer-tab" data-tab="chase">${t('chaseTitle')}</button>
    </div>
    <div class="aegis-explorer-search-group">
      <input type="text" class="aegis-explorer-search-input" placeholder="${t('searchPlaceholder')}" />
      <div class="aegis-shopping-filter-bar">
        <div class="aegis-shopping-filter-group type-group">
          <button class="aegis-filter-chip active" data-shopping-type="all">${t('filterAllItems')}</button>
          <button class="aegis-filter-chip" data-shopping-type="weapon">${t('filterWeapons')}</button>
          <button class="aegis-filter-chip" data-shopping-type="armor">${t('filterArmor')}</button>
        </div>
        <div class="aegis-shopping-filter-group rarity-group">
          <button class="aegis-filter-chip active" data-shopping-rarity="all">${t('filterAllRarities')}</button>
          <button class="aegis-filter-chip" data-shopping-rarity="legendary">${t('filterLegendary')}</button>
          <button class="aegis-filter-chip" data-shopping-rarity="exotic">${t('filterExotic')}</button>
        </div>
        <div class="aegis-shopping-filter-group priority-group">
          <button class="aegis-filter-chip active" data-shopping-priority="all">${t('filterAllPriorities')}</button>
          <button class="aegis-filter-chip chip-high" data-shopping-priority="high">${t('filterPriorityHigh')}</button>
          <button class="aegis-filter-chip chip-med" data-shopping-priority="medium">${t('filterPriorityMedium')}</button>
          <button class="aegis-filter-chip chip-low" data-shopping-priority="low">${t('filterPriorityLow')}</button>
          <button class="aegis-filter-chip chip-niche" data-shopping-priority="niche">${t('filterPriorityNiche')}</button>
        </div>
        <div class="aegis-shopping-filter-group status-group">
          <button class="aegis-filter-chip active" data-shopping-status="all">${t('filterAllStatuses')}</button>
          <button class="aegis-filter-chip chip-ready" data-shopping-status="ready">${t('filterStatusReady')}</button>
          <button class="aegis-filter-chip chip-suboptimal" data-shopping-status="suboptimal">${t('filterStatusSuboptimal')}</button>
          <button class="aegis-filter-chip chip-missing" data-shopping-status="missing">${t('filterStatusMissing')}</button>
        </div>
      </div>
      <div class="aegis-explorer-selects">
        <div class="aegis-combobox-wrapper" data-combobox-id="category">
          <input type="text" class="aegis-combobox-input aegis-explorer-category-input" placeholder="${t('categoryPlaceholder')}" />
          <span class="aegis-combobox-arrow">▾</span>
          <div class="aegis-combobox-menu hidden">
            <div class="aegis-combobox-options"></div>
          </div>
        </div>

        <div class="aegis-combobox-wrapper" data-combobox-id="frame">
          <input type="text" class="aegis-combobox-input aegis-explorer-frame-input" placeholder="${t('framePlaceholder')}" />
          <span class="aegis-combobox-arrow">▾</span>
          <div class="aegis-combobox-menu hidden">
            <div class="aegis-combobox-options"></div>
          </div>
        </div>
      </div>
      <div class="aegis-explorer-selects">
        <div class="aegis-combobox-wrapper" data-combobox-id="element">
          <input type="text" class="aegis-combobox-input aegis-explorer-element-input" placeholder="${t('elementPlaceholder')}" />
          <span class="aegis-combobox-arrow">▾</span>
          <div class="aegis-combobox-menu hidden">
            <div class="aegis-combobox-options"></div>
          </div>
        </div>

        <div class="aegis-combobox-wrapper" data-combobox-id="ammo">
          <input type="text" class="aegis-combobox-input aegis-explorer-ammo-input" placeholder="${t('ammoPlaceholder')}" />
          <span class="aegis-combobox-arrow">▾</span>
          <div class="aegis-combobox-menu hidden">
            <div class="aegis-combobox-options"></div>
          </div>
        </div>
      </div>
      <div class="aegis-explorer-selects">
        <div class="aegis-combobox-wrapper" data-combobox-id="source">
          <input type="text" class="aegis-combobox-input aegis-explorer-source-input" placeholder="${t('sourcePlaceholder')}" />
          <span class="aegis-combobox-arrow">▾</span>
          <div class="aegis-combobox-menu hidden">
            <div class="aegis-combobox-options"></div>
          </div>
        </div>
      </div>
      <div class="aegis-explorer-sub-controls">
        <label class="aegis-explorer-checkbox-label">
          <input type="checkbox" class="aegis-explorer-hide-completed" />
          ${t('hideCheckedOff')}
        </label>
        <div class="aegis-explorer-progress-container">
          <span class="aegis-explorer-progress-text">${t('completedProgress', { count: 0, total: 0, pct: 0 })}</span>
          <div class="aegis-explorer-progress-bg">
            <div class="aegis-explorer-progress-bar"></div>
          </div>
        </div>
      </div>
    </div>
    <div class="aegis-explorer-results">
      <div class="aegis-explorer-empty">${t('loadingDatabase')}</div>
    </div>
    <details class="aegis-diagnostic-logs">
      <summary class="aegis-diagnostic-logs-summary">${t('diagnosticLogsTitle')}</summary>
      <div class="aegis-diagnostic-logs-content"></div>
    </details>
  `;

  document.body.appendChild(fab);
  document.body.appendChild(panel);

  const diagContent = panel.querySelector('.aegis-diagnostic-logs-content');
  if (diagContent) {
    diagContent.textContent = diagnosticLogs.join('\n') + (diagnosticLogs.length > 0 ? '\n' : '');
  }

  const closeBtn = panel.querySelector<HTMLButtonElement>('.aegis-explorer-close');
  const searchInput = panel.querySelector('.aegis-explorer-search-input');
  const hideCompletedCheckbox = panel.querySelector('.aegis-explorer-hide-completed');

  fab.addEventListener('click', () => {
    panel.classList.toggle('open');
    if (panel.classList.contains('open')) {
      populateFilters(renderResults);
      populateSourceFilter(renderResults);
      populateComboboxMenu('element', renderResults);
      populateComboboxMenu('ammo', renderResults);
      renderResults();
    }
  });

  closeBtn?.addEventListener('click', () => panel.classList.remove('open'));
  const closeOnEscape = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && panel.classList.contains('open')) closeBtn?.click();
  };
  document.addEventListener('keydown', closeOnEscape, true);
  searchInput?.addEventListener('input', renderResults);

  // Setup Shopping List Filter chips
  panel.querySelectorAll('[data-shopping-type]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      panel.querySelectorAll('[data-shopping-type]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      contentState.shoppingTypeFilter = (btn.getAttribute('data-shopping-type') || 'all') as any;
      renderResults();
    });
  });

  panel.querySelectorAll('[data-shopping-rarity]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      panel.querySelectorAll('[data-shopping-rarity]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      contentState.shoppingRarityFilter = (btn.getAttribute('data-shopping-rarity') || 'all') as any;
      renderResults();
    });
  });

  panel.querySelectorAll('[data-shopping-priority]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      panel.querySelectorAll('[data-shopping-priority]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      contentState.shoppingPriorityFilter = (btn.getAttribute('data-shopping-priority') || 'all') as any;
      renderResults();
    });
  });

  panel.querySelectorAll('[data-shopping-status]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      panel.querySelectorAll('[data-shopping-status]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      contentState.shoppingStatusFilter = (btn.getAttribute('data-shopping-status') || 'all') as any;
      renderResults();
    });
  });

  // Setup Combobox event listeners for dropdown popups
  ['category', 'frame', 'element', 'ammo', 'source'].forEach(id => {
    const wrapper = panel.querySelector(`.aegis-combobox-wrapper[data-combobox-id="${id}"]`) as HTMLElement;
    if (!wrapper) return;
    const input = wrapper.querySelector('.aegis-combobox-input') as HTMLInputElement;
    const menu = wrapper.querySelector('.aegis-combobox-menu') as HTMLElement;

    const openMenu = () => {
      panel.querySelectorAll('.aegis-combobox-menu').forEach(m => {
        if (m !== menu) m.classList.add('hidden');
      });
      panel.querySelectorAll('.aegis-combobox-wrapper').forEach(w => {
        if (w !== wrapper) w.classList.remove('active');
      });

      populateComboboxMenu(id, renderResults);
      wrapper.classList.add('active');
      menu.classList.remove('hidden');
    };

    input?.addEventListener('focus', openMenu);
    input?.addEventListener('click', (e) => {
      e.stopPropagation();
      openMenu();
    });

    input?.addEventListener('input', () => {
      populateComboboxMenu(id, renderResults);
      if (id === 'category') populateFramesFilter(input.value, renderResults);
      if (id === 'ammo') populateFilters(renderResults);
      renderResults();
    });
  });

  // Global click listener to dismiss open combobox menus
  const closeComboboxes = (e: MouseEvent) => {
    const target = e.target as HTMLElement;
    if (!target.closest('.aegis-combobox-wrapper')) {
      document.querySelectorAll('.aegis-combobox-menu').forEach(m => m.classList.add('hidden'));
      document.querySelectorAll('.aegis-combobox-wrapper').forEach(w => w.classList.remove('active'));
    }
  };
  document.addEventListener('click', closeComboboxes);
  explorerUi = { fab, panel, close: closeComboboxes, escape: closeOnEscape };

  // Tab switching setup
  const tabs = panel.querySelectorAll('.aegis-explorer-tab');
  const searchGroup = panel.querySelector('.aegis-explorer-search-group') as HTMLElement;
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      contentState.activeTab = tab.getAttribute('data-tab') || 'explorer';

      panel.classList.toggle('tab-shopping', contentState.activeTab === 'shopping');
      panel.classList.toggle('tab-chase', contentState.activeTab === 'chase');
      panel.classList.toggle('tab-explorer', contentState.activeTab === 'explorer');

      if (contentState.activeTab === 'chase') {
        if (searchGroup) searchGroup.style.display = 'none';
      } else {
        if (searchGroup) searchGroup.style.display = 'flex';
      }
      renderResults();
    });
  });

  hideCompletedCheckbox?.addEventListener('change', () => {
    renderResults();
  });

  // Attach infinite scroll and event delegation on resultsContainer
  const resultsContainer = panel.querySelector('.aegis-explorer-results') as HTMLElement | null;
  if (resultsContainer) {
    // Infinite scroll listener for progressive chunk loading
    resultsContainer.addEventListener('scroll', () => {
      if (contentState.activeTab !== 'explorer') return;
      if (resultsContainer.scrollTop + resultsContainer.clientHeight >= resultsContainer.scrollHeight - 350) {
        renderNextExplorerChunk();
      }
    }, { passive: true });

    // Single shared click delegation listener for all explorer rows
    resultsContainer.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;

      // Filter in Vault button action
      const filterBtn = target.closest('[data-action="filter-vault"]');
      if (filterBtn) {
        e.stopPropagation();
        const row = filterBtn.closest('.aegis-explorer-row');
        const name = row?.getAttribute('data-weapon-name');
        if (name) triggerDimSearch(normName(name));
        return;
      }

      // Chase weapon button action
      const chaseBtn = target.closest('[data-action="chase-weapon"]') as HTMLButtonElement | null;
      if (chaseBtn) {
        e.stopPropagation();
        const row = chaseBtn.closest('.aegis-explorer-row');
        const name = row?.getAttribute('data-weapon-name');
        if (name) {
          const norm = normName(name);
          const db = contentState.aegisSheetDb;
          const w = db?.weapons[norm];
          if (contentState.chaseList[norm]) {
            delete contentState.chaseList[norm];
            chaseBtn.classList.remove('aegis-btn-chase-active');
            chaseBtn.textContent = t('addChase');
          } else if (w) {
            const manifestW = getManifestWeapon(norm);
            contentState.chaseList[norm] = createChaseItem(w.name, w, manifestW);
            chaseBtn.classList.add('aegis-btn-chase-active');
            chaseBtn.textContent = t('removeChase');
          }
          chrome.storage.local.set({ aegisChaseList: contentState.chaseList });
          if (contentState.activeTab === 'chase') {
            renderResults();
          }
        }
        return;
      }

      // Destiny.Report link action
      if (target.closest('.aegis-btn-report')) {
        e.stopPropagation();
        return;
      }

      // Row expand / collapse accordion
      const row = target.closest('.aegis-explorer-row') as HTMLElement | null;
      if (row) {
        if (target.closest('.aegis-explorer-row-actions') || target.closest('.aegis-checklist-toggle')) {
          return;
        }
        const currentExpanded = resultsContainer.querySelector('.aegis-explorer-row.expanded');
        if (currentExpanded && currentExpanded !== row) {
          currentExpanded.classList.remove('expanded');
        }
        row.classList.toggle('expanded');
      }
    });

    // Single shared change delegation listener for Checklist checkboxes
    resultsContainer.addEventListener('change', (e) => {
      const target = e.target as HTMLInputElement;
      if (target.matches('.aegis-checklist-checkbox')) {
        const row = target.closest('.aegis-explorer-row');
        const name = row?.getAttribute('data-weapon-name');
        if (name) {
          const norm = normName(name);
          if (target.checked) {
            contentState.completedWeapons[norm] = true;
            row?.classList.add('completed');
          } else {
            delete contentState.completedWeapons[norm];
            row?.classList.remove('completed');
          }
          chrome.storage.local.set({ aegisCompletedWeapons: contentState.completedWeapons });
          updateProgressIndicator();
          const hideCheckbox = document.querySelector('.aegis-explorer-hide-completed') as HTMLInputElement | null;
          if (hideCheckbox?.checked) {
            renderResults();
          }
        }
      }
    });
  }
}
