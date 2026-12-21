import { t, getLocalizedCategory, getLocalizedElement, getLocalizedFrame } from '../../i18n';
import { getDimSearchInput, setDimSearchInput } from '../dim-search';
import { AMMO_TYPE_MAP } from '../normalize';
import { contentState } from '../state';

export const comboboxOptions: Record<string, string[]> = {
  category: [],
  frame: [],
  element: ['Kinetic', 'Arc', 'Solar', 'Void', 'Stasis', 'Strand'],
  ammo: ['Primary', 'Special', 'Heavy'],
  source: [],
  'widget-source': []
};

export function populateComboboxMenu(id: string, onChanged?: () => void) {
  const wrapper = document.querySelector(`.aegis-combobox-wrapper[data-combobox-id="${id}"]`);
  if (!wrapper) return;

  const optionsContainer = wrapper.querySelector('.aegis-combobox-options');
  const input = wrapper.querySelector('.aegis-combobox-input') as HTMLInputElement;
  if (!optionsContainer || !input) return;

  const filterText = input.value.toLowerCase().trim();
  const list = comboboxOptions[id] || [];

  const keyMap: Record<string, string> = {
    category: t('allCategories'),
    frame: t('allFrames'),
    element: t('allElements'),
    ammo: t('allAmmo'),
    source: t('allSources'),
    'widget-source': t('allSources')
  };

  const displayTitle = keyMap[id] || `All ${id.charAt(0).toUpperCase() + id.slice(1)}s`;
  let html = `<div class="aegis-combobox-option all-option" data-value="">${displayTitle}</div>`;

  const filtered = list.filter(item => !filterText || item.toLowerCase().includes(filterText));

  if (filtered.length === 0) {
    html += `<div class="aegis-combobox-empty">${t('noMatchingWeapons')}</div>`;
  } else {
    for (const item of filtered) {
      let displayLabel = item;
      if (id === 'element') displayLabel = getLocalizedElement(item);
      else if (id === 'frame') displayLabel = getLocalizedFrame(item);
      else if (id === 'category') displayLabel = getLocalizedCategory(item);
      else if (id === 'ammo') displayLabel = t(item.toLowerCase());

      const isSelected = input.value.trim().toLowerCase() === item.trim().toLowerCase();
      const selectedClass = isSelected ? 'selected' : '';
      const checkMark = isSelected ? '<span class="aegis-combobox-check">✓</span>' : '';
      const subLabel = displayLabel !== item ? ` <span class="aegis-combobox-sublabel">(${item})</span>` : '';
      html += `
        <div class="aegis-combobox-option ${selectedClass}" data-value="${item.replace(/"/g, '&quot;')}">
          <span>${displayLabel}${subLabel}</span>
          ${checkMark}
        </div>
      `;
    }
  }

  optionsContainer.innerHTML = html;

  optionsContainer.querySelectorAll('.aegis-combobox-option').forEach(optEl => {
    optEl.addEventListener('click', (e) => {
      e.stopPropagation();
      const val = optEl.getAttribute('data-value') || '';
      input.value = val;
      wrapper.classList.remove('active');
      wrapper.querySelector('.aegis-combobox-menu')?.classList.add('hidden');

      if (id === 'category') populateFramesFilter(val, onChanged);
      if (id === 'ammo') populateFilters(onChanged);
      if (id === 'widget-source') {
        const mainSearchInput = getDimSearchInput();
        if (mainSearchInput && val) {
          setDimSearchInput(mainSearchInput, `aegis:s:${val} `);
        }
        const widgetMenu = document.querySelector('.aegis-search-widget-menu');
        if (widgetMenu) widgetMenu.classList.add('hidden');
      }

      onChanged?.();
    });
  });
}

export function populateFramesFilter(selectedCat: string, onChanged?: () => void) {
  if (!contentState.aegisSheetDb) return;

  const frames = new Set<string>();
  const normCat = selectedCat.toLowerCase().trim();

  if (normCat) {
    for (const [cat, list] of Object.entries(contentState.aegisSheetDb.categories)) {
      if (cat.toLowerCase().includes(normCat)) {
        for (const w of list) {
          if (w.frame) frames.add(w.frame.trim());
        }
      }
    }
  } else {
    for (const w of Object.values(contentState.aegisSheetDb.weapons)) {
      if (w.frame) frames.add(w.frame.trim());
    }
  }

  comboboxOptions.frame = Array.from(frames).sort();
  populateComboboxMenu('frame', onChanged);
}

export function populateFilters(onChanged?: () => void) {
  if (!contentState.aegisSheetDb || !contentState.aegisSheetDb.categories) return;

  const ammoInput = document.querySelector('.aegis-explorer-ammo-input') as HTMLInputElement;
  const selectedAmmo = ammoInput ? ammoInput.value.toLowerCase().trim() : '';

  const categories = Object.keys(contentState.aegisSheetDb.categories).sort();
  const validCats: string[] = [];

  for (const cat of categories) {
    if (selectedAmmo) {
      const weaponAmmo = (AMMO_TYPE_MAP[cat] || 'Other').toLowerCase();
      if (!weaponAmmo.includes(selectedAmmo)) continue;
    }
    validCats.push(cat);
  }

  comboboxOptions.category = validCats;
  populateComboboxMenu('category', onChanged);

  const catInput = document.querySelector('.aegis-explorer-category-input') as HTMLInputElement;
  populateFramesFilter(catInput ? catInput.value : '', onChanged);
}

export function populateSourceFilter(onChanged?: () => void) {
  if (!contentState.aegisSheetDb || !contentState.aegisSheetDb.weapons) return;

  const sources = new Set<string>();
  for (const w of Object.values(contentState.aegisSheetDb.weapons)) {
    if (w.source) {
      const trimmed = w.source.trim();
      if (trimmed) sources.add(trimmed);
    }
  }

  const sorted = Array.from(sources).sort();
  comboboxOptions.source = sorted;
  comboboxOptions['widget-source'] = sorted;
  populateComboboxMenu('source', onChanged);
  populateComboboxMenu('widget-source', onChanged);
}
