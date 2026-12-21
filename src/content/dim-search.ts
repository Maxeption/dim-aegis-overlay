import { DIM_SEARCH_INPUT_SELECTOR } from './host';

export function getDimSearchInput(): HTMLInputElement | null {
  return document.querySelector<HTMLInputElement>(DIM_SEARCH_INPUT_SELECTOR);
}

export function setDimSearchInput(searchInput: HTMLInputElement, value: string) {
  const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  if (nativeSetter) {
    nativeSetter.call(searchInput, value);
  } else {
    searchInput.value = value;
  }
  searchInput.dispatchEvent(new Event('input', { bubbles: true }));
  searchInput.dispatchEvent(new Event('change', { bubbles: true }));
}

export function triggerDimSearch(weaponName: string) {
  const searchInput = getDimSearchInput();
  if (searchInput) {
    setDimSearchInput(searchInput, `name:"${weaponName}"`);

    const wrapper = searchInput.parentElement;
    if (wrapper) {
      wrapper.classList.remove('aegis-search-flash');
      void wrapper.offsetWidth; // Force layout recalculation
      wrapper.classList.add('aegis-search-flash');
    }
  }
}

export function triggerDimSearchForIds(instanceIds: string[]) {
  const searchInput = getDimSearchInput();
  if (searchInput && instanceIds.length > 0) {
    const query = instanceIds.map(id => `id:${id}`).join(' or ');
    setDimSearchInput(searchInput, query);

    const wrapper = searchInput.parentElement;
    if (wrapper) {
      wrapper.classList.remove('aegis-search-flash');
      void wrapper.offsetWidth; // Force reflow
      wrapper.classList.add('aegis-search-flash');
    }
  }
}
