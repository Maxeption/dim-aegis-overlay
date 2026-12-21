import { t } from '../i18n';
import { getDimSearchInput, setDimSearchInput, triggerDimSearchForIds } from './dim-search';
import { isElementOrAncestorDimmed } from './dimming-sync';
import { getAegisFilterLabel, matchesAegisFilter } from './filter-eval';
import { IS_WINNOWER_HOST } from './host';
import { contentState, weaponDataMap } from './state';

export interface SearchWidgetCallbacks {
  populateSourceFilter: () => void;
  populateComboboxMenu: (id: string) => void;
}

let searchWidget: {
  input: HTMLInputElement;
  container: HTMLElement;
  button: HTMLButtonElement;
  menu: HTMLElement;
  close: (event: MouseEvent) => void;
} | null = null;
const observedSearchInputs = new WeakSet<HTMLInputElement>();

let activeAegisFilter: string | null = null;
let activeAegisFilterLabel: string | null = null;
let activeAegisMatchedIds: string[] = [];
let aegisPillCountTimer: ReturnType<typeof setTimeout> | undefined;

export function getActiveAegisFilter(): string | null {
  return activeAegisFilter;
}

export function setupSearchWidget(callbacks: SearchWidgetCallbacks) {
  // Winnower's own filter input matches this selector; injecting the widget
  // there would rewrite Winnower's controlled input.
  if (IS_WINNOWER_HOST) return;
  const searchInput = getDimSearchInput();
  if (!searchInput) return;

  const searchWrapper = searchInput.parentElement;
  if (!searchWrapper) return;

  if (searchWidget?.input === searchInput && searchWidget.container.parentElement === searchWrapper &&
    searchWidget.container.querySelector('.aegis-search-widget-btn') === searchWidget.button &&
    searchWidget.container.querySelector('.aegis-search-widget-menu') === searchWidget.menu) return;

  // Markup can survive an extension reload without its original event handlers.
  if (searchWidget) {
    document.removeEventListener('click', searchWidget.close);
    searchWidget.container.remove();
    searchWidget = null;
  }
  document.querySelectorAll('.aegis-search-widget').forEach(widget => widget.remove());

  // Closure state variables for modular filter building
  let activeTarget = 'perk'; // 'perk', 'weapon', 'armor2p', 'armor4p'
  let activeCondition = '>='; // '=', '>=', '<='

  const widgetContainer = document.createElement('div');
  widgetContainer.className = 'aegis-search-widget';

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'aegis-search-widget-btn';
  button.title = t('aegisFilters');
  button.innerHTML = `
    <svg viewBox="0 0 24 24" class="aegis-widget-icon" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
    </svg>
  `;

  const menu = document.createElement('div');
  menu.className = 'aegis-search-widget-menu hidden';
  menu.innerHTML = `
    <div class="aegis-menu-header">${t('aegisFilters')}</div>
    
    <div class="aegis-widget-row">
      <div class="aegis-row-label">${t('target')}</div>
      <div class="aegis-btn-group" data-group="target">
        <button type="button" class="aegis-group-btn active" data-value="perk">${t('targetPerk')}</button>
        <button type="button" class="aegis-group-btn" data-value="weapon">${t('targetWeapon')}</button>
        <button type="button" class="aegis-group-btn" data-value="source">${t('targetSource')}</button>
        <button type="button" class="aegis-group-btn" data-value="armor2p">${t('targetArmor2p')}</button>
        <button type="button" class="aegis-group-btn" data-value="armor4p">${t('targetArmor4p')}</button>
      </div>
    </div>

    <div class="aegis-widget-row">
      <div class="aegis-row-label">${t('condition')}</div>
      <div class="aegis-btn-group" data-group="condition">
        <button type="button" class="aegis-group-btn active" data-value=">=">${t('orBetter')}</button>
        <button type="button" class="aegis-group-btn" data-value="=">${t('only')}</button>
        <button type="button" class="aegis-group-btn" data-value="<=">${t('orWorse')}</button>
      </div>
    </div>

    <div class="aegis-widget-row">
      <div class="aegis-row-label">${t('grade')}</div>
      <div class="aegis-grade-grid">
        <button type="button" class="aegis-grade-btn" data-grade="s">S</button>
        <button type="button" class="aegis-grade-btn" data-grade="a">A</button>
        <button type="button" class="aegis-grade-btn" data-grade="b">B</button>
        <button type="button" class="aegis-grade-btn" data-grade="c">C</button>
      </div>
    </div>

    <div class="aegis-menu-divider"></div>

    <div class="aegis-widget-row">
      <div class="aegis-row-label">${t('activitySource')}</div>
      <div class="aegis-combobox-wrapper" data-combobox-id="widget-source" style="width: 100% !important;">
        <input type="text" class="aegis-combobox-input aegis-widget-source-input" placeholder="${t('sourcePlaceholder')}" />
        <span class="aegis-combobox-arrow">▾</span>
        <div class="aegis-combobox-menu hidden">
          <div class="aegis-combobox-options"></div>
        </div>
      </div>
    </div>

    <div class="aegis-menu-divider"></div>

    <div class="aegis-widget-row">
      <div class="aegis-row-label">${t('shortcuts')}</div>
      <div class="aegis-shortcuts-grid">
        <button type="button" class="aegis-shortcut-btn" data-shortcut="aegis:5/5">${t('perfectRollFilter')}</button>
        <button type="button" class="aegis-shortcut-btn" data-shortcut="aegis:omni">${t('omniRollFilter')}</button>
        <button type="button" class="aegis-shortcut-btn" data-shortcut="aegis:god">${t('godRolls')}</button>
        <button type="button" class="aegis-shortcut-btn" data-shortcut="aegis:shopping">${t('shoppingList')}</button>
        <button type="button" class="aegis-shortcut-btn" data-shortcut="aegis:upgrade">${t('upgradeable')}</button>
        <button type="button" class="aegis-shortcut-btn" data-shortcut="aegis:chase">${t('chaseList')}</button>
      </div>
    </div>

    <div class="aegis-menu-divider"></div>
    <button type="button" class="aegis-menu-clear-btn">${t('clearActiveFilter')}</button>
  `;

  widgetContainer.appendChild(button);
  widgetContainer.appendChild(menu);

  // Inject widget right after searchInput
  searchInput.after(widgetContainer);

  // Position relative is required for absolute dropdown anchoring
  searchWrapper.style.setProperty('position', 'relative', 'important');

  // Setup Activity Source Combobox in Widget
  const widgetSourceWrapper = menu.querySelector('.aegis-combobox-wrapper[data-combobox-id="widget-source"]') as HTMLElement;
  if (widgetSourceWrapper) {
    const wsInput = widgetSourceWrapper.querySelector('.aegis-combobox-input') as HTMLInputElement;
    const wsMenu = widgetSourceWrapper.querySelector('.aegis-combobox-menu') as HTMLElement;

    const openWidgetSourceMenu = () => {
      callbacks.populateSourceFilter();
      widgetSourceWrapper.classList.add('active');
      wsMenu.classList.remove('hidden');
    };

    wsInput?.addEventListener('focus', openWidgetSourceMenu);
    wsInput?.addEventListener('click', (e) => {
      e.stopPropagation();
      openWidgetSourceMenu();
    });

    wsInput?.addEventListener('input', () => {
      callbacks.populateComboboxMenu('widget-source');
      if (wsInput.value.trim()) {
        setDimSearchInput(searchInput, `aegis:s:${wsInput.value.trim()}`);
      }
    });
  }

  // Toggle dropdown on button click
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    callbacks.populateSourceFilter();
    menu.classList.toggle('hidden');
  });

  // Handle Target selection clicks
  const targetGroup = menu.querySelector('[data-group="target"]') as HTMLElement;
  targetGroup.addEventListener('click', (e) => {
    const btn = e.target as HTMLButtonElement;
    if (!btn.classList.contains('aegis-group-btn')) return;
    targetGroup.querySelectorAll('.aegis-group-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    activeTarget = btn.getAttribute('data-value') || 'perk';
  });

  // Handle Condition selection clicks
  const conditionGroup = menu.querySelector('[data-group="condition"]') as HTMLElement;
  conditionGroup.addEventListener('click', (e) => {
    const btn = e.target as HTMLButtonElement;
    if (!btn.classList.contains('aegis-group-btn')) return;
    conditionGroup.querySelectorAll('.aegis-group-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    activeCondition = btn.getAttribute('data-value') || '>=';
  });

  // Handle Grade button clicks (constructs & triggers filter)
  const gradeGrid = menu.querySelector('.aegis-grade-grid') as HTMLElement;
  gradeGrid.addEventListener('click', (e) => {
    const btn = e.target as HTMLButtonElement;
    if (!btn.classList.contains('aegis-grade-btn')) return;

    const grade = btn.getAttribute('data-grade') || 's';
    const prefixes: Record<string, string> = {
      perk: 'aegis:p:',
      weapon: 'aegis:w:',
      source: 'aegis:s:',
      armor2p: 'aegis:a:2p:',
      armor4p: 'aegis:a:4p:'
    };

    const prefix = prefixes[activeTarget] || 'aegis:p:';
    const op = activeCondition === '=' ? '' : activeCondition;
    const query = `${prefix}${op}${grade}`;

    setDimSearchInput(searchInput, `${query} `);

    menu.classList.add('hidden');
  });

  // Handle Shortcut button clicks
  const shortcutsGrid = menu.querySelector('.aegis-shortcuts-grid') as HTMLElement;
  shortcutsGrid.addEventListener('click', (e) => {
    const btn = e.target as HTMLButtonElement;
    if (!btn.classList.contains('aegis-shortcut-btn')) return;

    const query = btn.getAttribute('data-shortcut');
    if (query) {
      setDimSearchInput(searchInput, `${query} `);
    }
    menu.classList.add('hidden');
  });

  // Handle Clear Filter click
  const clearBtn = menu.querySelector('.aegis-menu-clear-btn') as HTMLButtonElement;
  clearBtn.addEventListener('click', () => {
    setDimSearchInput(searchInput, '');
    menu.classList.add('hidden');
  });

  // Close dropdown on click outside
  const close = (e: MouseEvent) => {
    if (!widgetContainer.contains(e.target as Node)) {
      menu.classList.add('hidden');
    }
  };
  document.addEventListener('click', close);
  searchWidget = { input: searchInput, container: widgetContainer, button, menu, close };
}

function collectMatchingDimIds(): string[] {
  if (!activeAegisFilter || IS_WINNOWER_HOST) return [];
  const searchInput = getDimSearchInput();
  const hasDimFilter = !!(searchInput?.value.trim());
  const ids: string[] = [];
  const seen = new Set<string>();
  const dimCheckCache = new Map<HTMLElement, boolean>();

  document.querySelectorAll<HTMLElement>('[data-aegis-item-hash]').forEach(item => {
    if (item.closest('.item-popup, [class*="item-popup"], [class*="ItemPopup"], [class*="Compare"], [class*="compare"]')) return;
    if (item.style.pointerEvents === 'none' || item.style.opacity === '0.15') return;
    if (hasDimFilter && isElementOrAncestorDimmed(item, dimCheckCache, true)) return;
    const id = item.getAttribute('data-aegis-instance-id') || item.getAttribute('data-aegis-item-id');
    if (id && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  });
  return ids;
}

function updateAegisPillLayout(searchInput: HTMLInputElement, pill: HTMLElement | null) {
  if (!pill) {
    searchInput.style.removeProperty('padding-left');
    return;
  }
  requestAnimationFrame(() => {
    if (pill.isConnected) {
      const pillWidth = pill.getBoundingClientRect().width || 100;
      searchInput.style.setProperty('padding-left', `${36 + pillWidth + 8}px`, 'important');
    }
  });
}

export function updateAegisPillCount() {
  if (IS_WINNOWER_HOST) return;
  const searchInput = getDimSearchInput();
  if (!searchInput) return;
  const pill = searchInput.parentElement?.querySelector('.aegis-filter-pill') as HTMLElement | null;
  if (!activeAegisFilter) {
    activeAegisMatchedIds = [];
    return;
  }
  activeAegisMatchedIds = collectMatchingDimIds();
  if (!pill) return;
  const textSpan = pill.querySelector('.aegis-pill-text');
  if (textSpan) {
    const label = activeAegisFilterLabel || 'Aegis Filter';
    textSpan.textContent = `${label} (${activeAegisMatchedIds.length})`;
  }
  const selectBtn = pill.querySelector<HTMLButtonElement>('.aegis-pill-select-btn');
  if (selectBtn) {
    selectBtn.disabled = activeAegisMatchedIds.length === 0;
  }
  updateAegisPillLayout(searchInput, pill);
}

export function renderAegisFilterPill() {
  if (IS_WINNOWER_HOST) return; // DIM-only aegis: filter UI
  const searchInput = getDimSearchInput();
  if (!searchInput) return;

  const searchWrapper = searchInput.parentElement;
  if (!searchWrapper) return;

  let pill = searchWrapper.querySelector('.aegis-filter-pill') as HTMLElement | null;

  if (!activeAegisFilter) {
    activeAegisMatchedIds = [];
    if (pill) {
      pill.remove();
      searchInput.style.removeProperty('padding-left');
    }
    return;
  }

  if (!pill) {
    pill = document.createElement('div');
    pill.className = 'aegis-filter-pill';
    searchWrapper.appendChild(pill);
  }

  const textSpan = document.createElement('span');
  textSpan.className = 'aegis-pill-text';
  textSpan.textContent = activeAegisFilterLabel || 'Aegis Filter';

  const selectBtn = document.createElement('button');
  selectBtn.type = 'button';
  selectBtn.className = 'aegis-pill-select-btn';
  selectBtn.textContent = t('selectInDim');
  selectBtn.title = t('selectInDimTitle');
  selectBtn.disabled = activeAegisMatchedIds.length === 0;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'aegis-pill-close';
  closeBtn.innerHTML = '&times;';

  pill.replaceChildren(textSpan, selectBtn, closeBtn);

  selectBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const ids = collectMatchingDimIds();
    if (ids.length === 0) return;
    activeAegisFilter = null;
    activeAegisFilterLabel = null;
    activeAegisMatchedIds = [];
    renderAegisFilterPill();
    evaluateAegisFiltering();
    triggerDimSearchForIds(ids);
    searchInput.focus();
  });

  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    activeAegisFilter = null;
    activeAegisFilterLabel = null;
    activeAegisMatchedIds = [];
    renderAegisFilterPill();
    evaluateAegisFiltering();

    // Trigger search input update
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
  });

  // Adjust padding-left on search input
  updateAegisPillLayout(searchInput, pill);
}

export function evaluateAegisFiltering(items?: HTMLElement[] | NodeListOf<HTMLElement>) {
  if (IS_WINNOWER_HOST) return; // DIM-only aegis: filter UI
  const isFullPass = !items;
  items ??= document.querySelectorAll<HTMLElement>('[data-aegis-item-hash]');

  if (!activeAegisFilter) {
    items.forEach(item => {
      item.style.removeProperty('opacity');
      item.style.removeProperty('filter');
      item.style.removeProperty('pointer-events');
    });
    if (isFullPass) activeAegisMatchedIds = [];
    return;
  }

  const targetQuery = activeAegisFilter.replace(/^aegis:/i, '').toLowerCase().trim();
  const filterCtx = {
    aegisMode: contentState.aegisMode,
    aegisBadgeActivityMode: contentState.aegisBadgeActivityMode,
    chaseList: contentState.chaseList,
    sheetDb: contentState.aegisSheetDb,
    sheetDbPvE: contentState.aegisSheetDbPvE,
    sheetDbPvP: contentState.aegisSheetDbPvP,
  };

  items.forEach(item => {
    const data = weaponDataMap.get(item) || weaponDataMap.get(item.closest('[data-aegis-item-hash]') as HTMLElement) || weaponDataMap.get(item.querySelector('[data-aegis-item-hash]') as HTMLElement);
    const isMatch = matchesAegisFilter(targetQuery, data, filterCtx);

    if (isMatch) {
      // Let DIM's native search rules determine opacity (bright if matches DIM search, dimmed if not)
      item.style.removeProperty('opacity');
      item.style.removeProperty('filter');
      item.style.removeProperty('pointer-events');
    } else {
      // Force dimming because it failed the Aegis filter criteria
      item.style.setProperty('opacity', '0.15', 'important');
      item.style.setProperty('filter', 'grayscale(80%)', 'important');
      item.style.setProperty('pointer-events', 'none', 'important');
    }
  });

  if (isFullPass) {
    updateAegisPillCount();
  }
}

function processCompletedAegisToken(searchInput: HTMLInputElement, val: string, aegisMatch: RegExpMatchArray) {
  const fullMatchText = aegisMatch[0];
  const targetQuery = aegisMatch[1].toLowerCase();

  activeAegisFilter = fullMatchText;
  activeAegisFilterLabel = getAegisFilterLabel(targetQuery);

  // Strip aegis: filter token from search input using React-safe setter
  const newVal = val.replace(aegisMatch[0], '').replace(/\s+/g, ' ').trim();
  renderAegisFilterPill();
  setDimSearchInput(searchInput, newVal);
  evaluateAegisFiltering();
  clearTimeout(aegisPillCountTimer);
  aegisPillCountTimer = setTimeout(updateAegisPillCount, 300);
}

export function setupSearchFilterObserver(callbacks: SearchWidgetCallbacks) {
  if (IS_WINNOWER_HOST) return; // DIM-only - see setupSearchWidget
  const searchInput = getDimSearchInput();
  if (!searchInput) return;

  setupSearchWidget(callbacks);

  if (observedSearchInputs.has(searchInput)) return;
  observedSearchInputs.add(searchInput);

  searchInput.addEventListener('input', () => {
    const val = searchInput.value;

    // 1. Check if user typed a trailing space after an aegis: token (e.g. "aegis:god ")
    const spaceMatch = val.match(/\baegis:([a-z0-9+:-><=/]+)\s+/i);
    if (spaceMatch) {
      processCompletedAegisToken(searchInput, val, spaceMatch);
      return;
    }

    // 2. Check if user is actively typing an aegis: token (e.g. "aegis:g", "aegis:god")
    const liveMatch = val.match(/\baegis:([a-z0-9+:-><=/]+)/i);
    if (liveMatch) {
      const fullMatchText = liveMatch[0];
      const targetQuery = liveMatch[1].toLowerCase();

      activeAegisFilter = fullMatchText;
      activeAegisFilterLabel = getAegisFilterLabel(targetQuery);

      // Do NOT strip input text while user is typing! Live filter vault items
      evaluateAegisFiltering();
      return;
    }

    // 3. If there is no aegis: token in the input box and no active pill, clear filter state
    const searchWrapper = searchInput.parentElement;
    const hasPill = searchWrapper?.querySelector('.aegis-filter-pill');
    if (!hasPill) {
      activeAegisFilter = null;
      activeAegisFilterLabel = null;
    }

    // Run custom Aegis highlighting on all item elements
    evaluateAegisFiltering();
    if (hasPill && activeAegisFilter) {
      clearTimeout(aegisPillCountTimer);
      aegisPillCountTimer = setTimeout(updateAegisPillCount, 300);
    }
  });

  // Handle Enter / Tab keys to convert typed aegis: token into a pill
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === 'Tab') {
      const val = searchInput.value;
      const match = val.match(/\baegis:([a-z0-9+:-><=/]+)/i);
      if (match) {
        e.preventDefault();
        processCompletedAegisToken(searchInput, val, match);
      }
    }
  });

  // Handle input blur to convert typed aegis: token into a pill if complete
  searchInput.addEventListener('blur', () => {
    const val = searchInput.value;
    const match = val.match(/\baegis:([a-z0-9+:-><=/]+)/i);
    if (match) {
      processCompletedAegisToken(searchInput, val, match);
    }
  });
}
