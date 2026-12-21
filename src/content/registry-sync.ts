import { updateLocalizedRegistries } from '../hash-translator';
import { refreshLocalizedNames } from '../localized-display';
import { addDiagnosticLog } from './diagnostics';
import { IS_WINNOWER_HOST } from './host';
import { cleanPerkName } from './normalize';
import { contentState, failedWeaponRequests, inventoryEvaluations } from './state';

export function updatePerkNameToHash(perkRegistry: Record<string, { name: string; icon: string }>) {
  if (!perkRegistry) return;
  contentState.perkNameToHash = {};
  for (const [hashStr, p] of Object.entries(perkRegistry)) {
    const hash = parseInt(hashStr, 10);
    if (p && p.name && !isNaN(hash)) {
      contentState.perkNameToHash[p.name.toLowerCase().trim()] = hash;
      const clean = cleanPerkName(p.name);
      contentState.perkNameToHash[clean] = hash;
    }
  }
}

export function updatePerkNameToIcon(perkRegistry: Record<string, { name: string; icon: string }>) {
  if (!perkRegistry) return;
  for (const p of Object.values(perkRegistry)) {
    if (p && p.name && p.icon) {
      const cleanName = cleanPerkName(p.name);
      contentState.perkNameToIcon[cleanName] = p.icon;
      contentState.perkNameToIcon[p.name.toLowerCase().trim()] = p.icon;
    }
  }
}

export function updateNameToHashFromWishlist() {
  if (!contentState.wishlistDb) return;
  for (const [hashStr, rolls] of Object.entries(contentState.wishlistDb)) {
    const hash = parseInt(hashStr, 10);
    if (isNaN(hash)) continue;
    for (const roll of rolls) {
      if (roll.title) {
        const norm = roll.title.split('\n')[0].trim().toLowerCase();
        contentState.nameToHash[norm] = hash;
        const baseName = norm.replace(/\s*\([^)]+\)\s*$/, '').trim();
        contentState.nameToHash[baseName] = hash;
      }
    }
  }
}

/**
 * Debounced persistence of the perk registry. The registry updates constantly
 * while items are scanned; writing the full object to storage on every update
 * floods storage.onChanged listeners. Persist at most once every few seconds.
 */
let perkRegistryPersistTimer: ReturnType<typeof setTimeout> | null = null;
let pendingPerkRegistry: Record<string, { name: string; icon: string }> | null = null;

export function schedulePerkRegistryPersist(registry: Record<string, { name: string; icon: string }>) {
  pendingPerkRegistry = registry;
  if (perkRegistryPersistTimer) return;
  perkRegistryPersistTimer = setTimeout(() => {
    perkRegistryPersistTimer = null;
    if (pendingPerkRegistry) {
      chrome.storage.local.set({ perkRegistry: pendingPerkRegistry });
      pendingPerkRegistry = null;
    }
  }, 3000);
}

let registryObserver: MutationObserver | null = null;

export interface RegistryObserverCallbacks {
  onRefreshHoveredTooltip: () => void;
  onWeaponPerksLoaded: () => void;
}

/**
 * Sets up a MutationObserver on the global perk registry element to watch for
 * resolved perk names and trigger real-time updates to the active tooltip.
 */
export function setupRegistryObserver(callbacks: RegistryObserverCallbacks) {
  // The registry element is created by the main-world script, which does not
  // run on Winnower. Without this gate, every call would add another
  // body-wide observer waiting for an element that never appears.
  if (IS_WINNOWER_HOST) return;
  if (registryObserver) return;
  const registryEl = document.getElementById('aegis-global-perk-registry');
  if (!registryEl) {
    // Wait for the main world script to create the registry element
    registryObserver = new MutationObserver(() => {
      const el = document.getElementById('aegis-global-perk-registry');
      if (el) {
        registryObserver!.disconnect();
        registryObserver = null;
        setupRegistryObserver(callbacks);
      }
    });
    registryObserver.observe(document.body || document.documentElement, { childList: true, subtree: true });
    return;
  }

  const syncNames = () => {
    inventoryEvaluations.clear();
    try {
      const perks = JSON.parse(registryEl.getAttribute('data-registry') || '{}');
      const weapons = JSON.parse(document.getElementById('aegis-global-weapon-registry')?.getAttribute('data-registry') || '{}');
      const stats = JSON.parse(registryEl.getAttribute('data-stats') || '{}');
      updateLocalizedRegistries(perks, weapons, stats);
      updatePerkNameToIcon(perks);
      if (Object.keys(perks).length) schedulePerkRegistryPersist(perks);
      refreshLocalizedNames();
    } catch (e) {
      // Ignore
    }
  };

  registryObserver = new MutationObserver((mutations) => {
    if (mutations.some(mutation => mutation.attributeName === 'data-registry' || mutation.attributeName === 'data-stats')) syncNames();
    for (let i = 0; i < mutations.length; i++) {
      const mutation = mutations[i];
      if (mutation.type === 'attributes' && mutation.attributeName === 'data-registry') {
        callbacks.onRefreshHoveredTooltip();
      }

      if (mutation.type === 'attributes' && mutation.attributeName === 'data-weapon-perks-response') {
        const responseStr = registryEl.getAttribute('data-weapon-perks-response');
        if (responseStr) {
          registryEl.removeAttribute('data-weapon-perks-response'); // Clear immediately
          try {
            const { results } = JSON.parse(responseStr);
            let hasNewData = false;
            if (Array.isArray(results)) {
              for (const { name, possible, error } of results) {
                if (!name) continue;
                const norm = name.toLowerCase().trim();
                if (possible) {
                  failedWeaponRequests.delete(norm);
                  addDiagnosticLog(`Received perks response for "${name}" (Col3: ${possible.perk1s?.length || 0}, Col4: ${possible.perk2s?.length || 0}, Barrels: ${possible.barrels?.length || 0}, Mags: ${possible.mags?.length || 0}).`);
                  contentState.weaponPossiblePerksCache[norm] = possible;
                  hasNewData = true;
                } else {
                  failedWeaponRequests.set(norm, Date.now());
                  addDiagnosticLog(`Could not load perks for "${name}": ${error || 'unknown error'}`);
                }
              }
              if (hasNewData) {
                callbacks.onWeaponPerksLoaded();
              }
            }
          } catch (e) {
            // Ignore
          }
        }
      }
    }
  });

  registryObserver.observe(registryEl, {
    attributes: true,
    attributeFilter: ['data-registry', 'data-stats', 'data-weapon-perks-response'],
  });
  const weaponRegEl = document.getElementById('aegis-global-weapon-registry');
  if (weaponRegEl) registryObserver.observe(weaponRegEl, { attributes: true, attributeFilter: ['data-registry'] });
  syncNames();
}
