import { AegisArmorSet, AegisSheetDatabase } from '../types';

export interface ArmorLookupContext {
  mode: 'pve' | 'pvp' | 'both';
  armorSource: string;
  sheetDb: AegisSheetDatabase | null;
  sheetDbPvE: AegisSheetDatabase | null;
  sheetDbPvP: AegisSheetDatabase | null;
}

export function findAegisArmorSet(itemName: string, ctx: ArmorLookupContext): AegisArmorSet | null {
  const { mode, armorSource, sheetDb, sheetDbPvE, sheetDbPvP } = ctx;
  const activeDb = (mode === 'pvp' ? sheetDbPvP : sheetDbPvE) || sheetDb;
  if (!activeDb) return null;

  let db: Record<string, AegisArmorSet> | undefined;
  if (armorSource === 'lowco') {
    // User explicitly chose LowCo: check PvE database's LowCo armor data first
    const lowcoDb = (sheetDbPvE?.armor && Object.keys(sheetDbPvE.armor).length > 0)
      ? sheetDbPvE.armor
      : (sheetDb?.armor && Object.keys(sheetDb.armor).length > 0 ? sheetDb.armor : undefined);
    db = lowcoDb || activeDb.armor || activeDb.armorAegis || sheetDbPvP?.armorAegis;
  } else {
    // User chose Spreadsheet / Set Bonuses: use active mode's Set Bonuses (Finnald in PvP, Aegis in PvE)
    if (mode === 'pvp') {
      db = (sheetDbPvP?.armorAegis && Object.keys(sheetDbPvP.armorAegis).length > 0)
        ? sheetDbPvP.armorAegis
        : (activeDb.armorAegis || activeDb.armor);
    } else {
      db = (activeDb.armorAegis && Object.keys(activeDb.armorAegis).length > 0)
        ? activeDb.armorAegis
        : (activeDb.armor || activeDb.armorAegis);
    }
  }

  if (!db) return null;

  const normalizedName = itemName.toLowerCase().trim();

  // Try direct substring match first
  for (const [setName, data] of Object.entries(db)) {
    if (normalizedName.includes(setName)) {
      return data;
    }
  }

  // Fallback map for raid/dungeon sets with unique naming schemes
  const lowerName = normalizedName.replace(/[^a-z0-9\s]/g, '');

  // 1. Vault of Glass (Atheon's Memory)
  if (
    lowerName.includes('kabr') ||
    lowerName.includes('hezen lord') ||
    lowerName.includes('prime zealot') ||
    lowerName.includes('shattered vault') ||
    lowerName.includes('fragment of the prime') ||
    lowerName.includes('great prism')
  ) {
    return db["atheon's memory"] || null;
  }

  // 2. Crota's End (Crota's Memory)
  if (
    lowerName.includes('deathsinger') ||
    lowerName.includes('bone circlet') ||
    lowerName.includes('willbreaker') ||
    lowerName.includes('mark of the pit') ||
    lowerName.includes('unyielding casque') ||
    lowerName.includes('dogged gage') ||
    lowerName.includes('relentless harness') ||
    lowerName.includes('tireless strides') ||
    lowerName.includes('shroud of flies')
  ) {
    return db["crota's memory"] || null;
  }

  // 3. King's Fall (Oryx's Memory)
  if (
    lowerName.includes('war numen') ||
    lowerName.includes('darkhollow') ||
    lowerName.includes('mouth of ur') ||
    lowerName.includes('grasp of eir') ||
    lowerName.includes('chasm of yul') ||
    lowerName.includes('path of xol') ||
    lowerName.includes('bond of the wormlore')
  ) {
    return db["oryx's memory"] || null;
  }

  // 4. Garden of Salvation (Kentarch 3)
  if (lowerName.includes('kentarch') ||
    lowerName.includes('righteousness') ||
    lowerName.includes('exaltation') ||
    lowerName.includes('transcendence') ||
    lowerName.includes('ascendancy') ||
    lowerName.includes('temptation')) {
    return db["kentarch 3"] || null;
  }

  // 5. Root of Nightmares (Nezarec's Nightmare)
  if (
    lowerName.includes('agony') ||
    lowerName.includes('agonized') ||
    lowerName.includes('detestation') ||
    lowerName.includes('detested') ||
    lowerName.includes('trepidation')
  ) {
    return db["nezarec's nightmare"] || null;
  }

  // 6. Spire of the Watcher (TM Custom)
  if (
    lowerName.includes('tmgogburn') ||
    lowerName.includes('tmcogburn') ||
    lowerName.includes('tmearp') ||
    lowerName.includes('tmmoss')
  ) {
    return db["tm custom"] || null;
  }

  // 7. Iron Banner (Iron Panoply)
  if (
    lowerName.includes('iron companion') ||
    lowerName.includes('iron forerunner') ||
    lowerName.includes('iron truage') ||
    lowerName.includes('iron remembrance') ||
    lowerName.includes('iron fellowship') ||
    lowerName.includes('iron pledge') ||
    lowerName.includes('iron symmachy') ||
    lowerName.includes('iron will')
  ) {
    return db["iron panoply"] || db["iron battalion"] || null;
  }

  // 8. Grasp of Avarice (Yearning Echo)
  if (
    lowerName.includes('descending echo') ||
    lowerName.includes('twisting echo') ||
    lowerName.includes('corrupting echo')
  ) {
    return db["yearning echo"] || null;
  }

  return null;
}
