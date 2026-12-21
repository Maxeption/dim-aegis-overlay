import { ManifestWeapon } from '../types';

// Manifest Weapons On-Demand Engine
const MANIFEST_WEAPONS_CDN_URL =
  'https://raw.githubusercontent.com/Maxeption/dim-aegis-overlay/master/data/manifest-weapons.json';
const MANIFEST_WEAPONS_FALLBACK_URL =
  'https://raw.githubusercontent.com/Maxeption/dim-aegis-overlay/WIP/data/manifest-weapons.json';

let manifestWeaponsMap: Record<string, ManifestWeapon> = {};
let manifestWeaponsByHash: Record<number, ManifestWeapon> = {};
let manifestWeaponList: ManifestWeapon[] = [];
let manifestLoadingPromise: Promise<boolean> | null = null;
let manifestLoaded = false;

export function isManifestLoaded(): boolean {
  return manifestLoaded;
}

export function isManifestLoading(): boolean {
  return manifestLoadingPromise !== null;
}

export function getManifestWeapon(norm: string, itemHash?: number): ManifestWeapon | null {
  return manifestWeaponsMap[norm] || (itemHash ? manifestWeaponsByHash[itemHash] : null) || null;
}

export function getManifestWeaponList(): ManifestWeapon[] {
  return manifestWeaponList;
}

export async function loadManifestWeapons(): Promise<boolean> {
  if (manifestLoaded && manifestWeaponList.length > 0) return true;
  if (manifestLoadingPromise) return manifestLoadingPromise;

  manifestLoadingPromise = (async () => {
    try {
      let list: ManifestWeapon[] | null = null;

      // 1. Try local extension runtime asset (instant developer & local load)
      try {
        const localUrl = chrome.runtime.getURL('data/manifest-weapons.json');
        const localRes = await fetch(localUrl);
        if (localRes.ok) {
          list = await localRes.json();
        }
      } catch (e) {}

      // 2. Try chrome.storage.local cache
      if (!list || list.length === 0) {
        try {
          const stored = await chrome.storage.local.get(['aegisManifestWeapons']);
          if (stored.aegisManifestWeapons && Array.isArray(stored.aegisManifestWeapons) && stored.aegisManifestWeapons.length > 0) {
            list = stored.aegisManifestWeapons;
          }
        } catch (e) {}
      }

      // 3. Fetch from CDN mirror if not cached
      if (!list || list.length === 0) {
        try {
          const res = await fetch(MANIFEST_WEAPONS_CDN_URL, { cache: 'no-cache' });
          if (res.ok) {
            list = await res.json();
          }
        } catch (e) {}

        if (!list || list.length === 0) {
          try {
            const res = await fetch(MANIFEST_WEAPONS_FALLBACK_URL, { cache: 'no-cache' });
            if (res.ok) {
              list = await res.json();
            }
          } catch (e) {}
        }

        if (list && Array.isArray(list) && list.length > 0) {
          try {
            await chrome.storage.local.set({ aegisManifestWeapons: list });
          } catch (e) {}
        }
      }

      if (list && Array.isArray(list) && list.length > 0) {
        manifestWeaponList = list;
        manifestWeaponsMap = {};
        manifestWeaponsByHash = {};
        for (const w of list) {
          if (w.name) {
            const norm = w.name.toLowerCase().trim();
            if (!manifestWeaponsMap[norm] || (!w.superseded && manifestWeaponsMap[norm].superseded)) {
              manifestWeaponsMap[norm] = w;
            }
          }
          if (w.hash) {
            manifestWeaponsByHash[w.hash] = w;
          }
        }
        manifestLoaded = true;
        return true;
      }
    } catch (err) {
      console.warn('Failed to load manifest weapons database:', err);
    } finally {
      manifestLoadingPromise = null;
    }

    return false;
  })();

  return manifestLoadingPromise;
}
