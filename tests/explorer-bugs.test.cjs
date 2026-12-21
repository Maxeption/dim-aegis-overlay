const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function transpileFile(relPath) {
  const fullPath = path.join(__dirname, '..', relPath);
  return ts.transpileModule(fs.readFileSync(fullPath, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

function makeClassList(initial = []) {
  const set = new Set(initial);
  return {
    add: (...names) => names.forEach(n => set.add(n)),
    remove: (...names) => names.forEach(n => set.delete(n)),
    contains: name => set.has(name),
    toggle: (name, force) => {
      if (force === undefined) {
        if (set.has(name)) { set.delete(name); return false; }
        set.add(name); return true;
      }
      if (force) set.add(name); else set.delete(name);
      return force;
    },
  };
}

// ------------------------------------------------------------
// Part 1: Chase Tab (createChaseItem, doc click leak, owned index)
// ------------------------------------------------------------
{
  const docListeners = [];
  const searchListeners = new Map();
  const dropdownClasses = makeClassList(['hidden']);

  const searchInput = {
    value: '',
    isConnected: true,
    addEventListener: (type, cb) => searchListeners.set(type, cb),
    dispatchEvent() {},
  };
  const dropdown = {
    isConnected: true,
    classList: dropdownClasses,
    innerHTML: '',
    contains: node => node === dropdown,
    replaceChildren() {},
    addEventListener() {},
  };

  const doc = {
    querySelector: sel => ({
      '.aegis-chase-search-input': searchInput,
      '.aegis-chase-search-dropdown': dropdown,
    })[sel] || null,
    querySelectorAll: () => [],
    addEventListener: (type, cb) => docListeners.push({ type, cb }),
    removeEventListener: (type, cb) => {
      const idx = docListeners.findIndex(l => l.type === type && l.cb === cb);
      if (idx >= 0) docListeners.splice(idx, 1);
    },
  };

  const chaseState = {
    aegisMode: 'pve',
    aegisSheetDb: null,
    aegisSheetDbPvE: null,
    aegisSheetDbPvP: null,
    chaseList: {},
    completedWeapons: {},
    currentChaseSearchQuery: '',
    weaponPossiblePerksCache: {},
    perkNameToHash: {},
    enhancedToNormalMap: {},
    nameToHash: {},
  };

  const mocks = {
    '../../dom-utils': { safeSetInnerHTML() {} },
    '../../i18n': { t: (k, vars) => vars ? `${k}:${JSON.stringify(vars)}` : k },
    '../diagnostics': { addDiagnosticLog() {} },
    '../dim-search': { triggerDimSearchForIds() {} },
    '../manifest-weapons': {
      getManifestWeapon: () => null,
      getManifestWeaponList: () => [],
      isManifestLoaded: () => true,
      isManifestLoading: () => false,
      loadManifestWeapons: async () => true,
    },
    '../normalize': {
      cleanPerkName: s => (s || '').toLowerCase().trim(),
      cleanPerkNameForMatch: s => (s || '').toLowerCase().trim(),
      isPerkMatch: (a, b) => a.toLowerCase() === b.toLowerCase(),
      normName: s => (s || '').toLowerCase().trim(),
      parseRecommendations: str => (str || '').split('/').map(s => s.trim()).filter(Boolean),
    },
    '../state': {
      contentState: chaseState,
      expandedChaseWeapons: new Set(),
      failedWeaponRequests: new Map(),
      ownedItemsMap: new Map(),
      requestedWeapons: new Set(),
    },
    './explorer-tab': { updateProgressIndicator() {} },
  };

  const mod = { exports: {} };
  vm.runInNewContext(transpileFile('src/content/explorer/chase-tab.ts'), {
    module: mod,
    exports: mod.exports,
    document: doc,
    chrome: { storage: { local: { set() {} } } },
    require: spec => {
      if (Object.prototype.hasOwnProperty.call(mocks, spec)) return mocks[spec];
      throw new Error(`Unexpected require in chase-tab test: ${spec}`);
    },
  });

  const { createChaseItem, bindChaseSearchEvents, cleanupChaseSearchListener, indexOwnedItemsByName } = mod.exports;

  // Bug 1: createChaseItem leaves optional slots empty and populates only primary perk1/perk2
  const created = createChaseItem(
    'Fatebringer',
    {
      name: 'Fatebringer',
      barrel: 'Smallbore / Fluted Barrel',
      mag: 'Accurized Rounds / Tactical Mag',
      perk1: 'Explosive Payload / Rewind Rounds',
      perk2: 'Firefly / Frenzy',
      origin: 'Timelost',
      energy: 'Kinetic',
      frame: 'Adaptive',
      source: 'Vault of Glass',
    },
    {
      hash: 12345,
      icon: '/icon.png',
      damageType: 'Kinetic',
      damageIcon: '/kin.png',
      archetype: 'Adaptive',
      typeName: 'Hand Cannon',
      sourceName: 'Vault of Glass',
      barrels: ['Corkscrew Rifling'],
      magazines: ['Appended Mag'],
      origins: ['Fallback Origin'],
      perkColumns: [['Manifest P1'], ['Manifest P2']],
    }
  );
  assert.equal(created.barrel, '', 'barrel must stay blank');
  assert.equal(created.mag, '', 'mag must stay blank');
  assert.equal(created.origin, '', 'origin must stay blank');
  assert.equal(created.perk1, 'Explosive Payload');
  assert.equal(created.perk1Alt1, '', 'perk1Alt1 must stay blank');
  assert.equal(created.perk1Alt2, '', 'perk1Alt2 must stay blank');
  assert.equal(created.perk2, 'Firefly');
  assert.equal(created.perk2Alt1, '', 'perk2Alt1 must stay blank');
  assert.equal(created.perk2Alt2, '', 'perk2Alt2 must stay blank');

  // Manifest fallback when sheet weapon is absent
  const manifestOnly = createChaseItem('Test Rifle', null, {
    hash: 99,
    perkColumns: [['Rapid Hit', 'Outlaw'], ['Kill Clip']],
    barrels: ['Arrowhead Brake'],
    magazines: ['Ricochet Rounds'],
    origins: ['O'],
  });
  assert.equal(manifestOnly.barrel, '');
  assert.equal(manifestOnly.mag, '');
  assert.equal(manifestOnly.origin, '');
  assert.equal(manifestOnly.perk1, 'Rapid Hit');
  assert.equal(manifestOnly.perk1Alt1, '');
  assert.equal(manifestOnly.perk2, 'Kill Clip');
  assert.equal(manifestOnly.perk2Alt1, '');

  // Bug 2: Repeated bindChaseSearchEvents leaves at most 1 click listener; cleanup removes it
  for (let i = 0; i < 5; i++) bindChaseSearchEvents(() => {});
  assert.equal(docListeners.filter(l => l.type === 'click').length, 1, 'must not leak document click listeners across re-renders');
  dropdown.classList.remove('hidden');
  docListeners[0].cb({ target: {} });
  assert.ok(dropdown.classList.contains('hidden'), 'clicking outside hides dropdown');
  assert.equal(docListeners.length, 1, 'listener stays registered while dropdown is connected');
  cleanupChaseSearchListener();
  assert.equal(docListeners.length, 0, 'cleanupChaseSearchListener removes listener');

  // Disconnected dropdown auto-cleans listener on click
  bindChaseSearchEvents(() => {});
  assert.equal(docListeners.length, 1);
  dropdown.isConnected = false;
  docListeners[0].cb({ target: {} });
  assert.equal(docListeners.length, 0, 'disconnected dropdown cleans up its document click listener');

  // Bug 4: indexOwnedItemsByName groups multiple copies per normalized name
  const index = indexOwnedItemsByName([
    { instanceId: '1', name: 'Fatebringer', hash: 1, perkHashes: [], perkNames: [] },
    { instanceId: '2', name: '  fatebringer ', hash: 1, perkHashes: [], perkNames: [] },
    { instanceId: '3', name: 'Apex Predator', hash: 2, perkHashes: [], perkNames: [] },
  ]);
  assert.equal(index.get('fatebringer').length, 2);
  assert.equal(index.get('apex predator').length, 1);
  assert.equal(index.get('missing'), undefined);

  console.log('Passed: chase-tab createChaseItem parity, document listener cleanup, and owned-item indexing.');
}

// ------------------------------------------------------------
// Part 2: Shopping Tab (per-render cache, no collapsed alt eval, in-place toggle)
// ------------------------------------------------------------
{
  const primaryEl = { id: 'primary-item' };
  const altEl = { id: 'alt-item' };
  let evalCalls = [];

  const weaponDataMap = new WeakMap();
  weaponDataMap.set(primaryEl, { perksMap: { 1: { name: 'P1', icon: '' } }, activeHashes: [1] });
  weaponDataMap.set(altEl, { perksMap: { 2: { name: 'P2', icon: '' } }, activeHashes: [2] });

  const playerVaultInventory = new Map([
    ['primary weapon', [{ name: 'Primary Weapon', grade: 'S', element: primaryEl, hash: 100, isPerfect: false }]],
    ['alt weapon', [{ name: 'Alt Weapon', grade: 'A', element: altEl, hash: 200, isPerfect: false }]],
  ]);

  const shoppingState = {
    aegisMode: 'pve',
    aegisShoppingDb: {
      items: [
        {
          name: 'Primary Weapon',
          priority: 'high',
          role: 'DPS',
          source: 'Raid',
          column1: 'Perk A',
          column2: 'Perk B',
          alternatives: ['Alt Weapon'],
        },
        {
          name: 'Missing Weapon',
          priority: 'medium',
          role: 'Add Clear',
          source: 'Dungeon',
          column1: 'Perk C',
          column2: 'Perk D',
          alternatives: ['Alt Weapon'],
        },
      ],
    },
    aegisShoppingDbPvE: null,
    aegisShoppingDbPvP: null,
    aegisSheetDb: {
      weapons: {
        'primary weapon': { name: 'Primary Weapon', tier: 'S' },
        'alt weapon': { name: 'Alt Weapon', tier: 'A' },
      },
    },
    aegisSheetDbPvE: null,
    aegisSheetDbPvP: null,
    aegisGradeDisplayMode: 'equipped',
    aegisTwoTier: false,
    aegisBadgeStyle: 'classic',
    shoppingTypeFilter: 'all',
    shoppingRarityFilter: 'all',
    shoppingPriorityFilter: 'all',
    shoppingStatusFilter: 'all',
    perkNameToIcon: {},
    nameToHash: {},
  };
  shoppingState.aegisShoppingDbPvE = shoppingState.aegisShoppingDb;
  shoppingState.aegisSheetDbPvE = shoppingState.aegisSheetDb;

  const mocks = {
    '../../grading': { gradeValue: g => ({ 'S': 95, 'A': 85 }[g] || 50) },
    '../../tooltip': { hideTooltip() {}, showTooltip() {} },
    '../../i18n': { getLocalizedRole: r => r, t: (k, v) => v ? `${k}:${JSON.stringify(v)}` : k },
    '../../hash-translator': { getLocalizedPerkName: n => n, getPerkIcon: () => '' },
    '../../evaluation-i18n': { getLocalizedSourceText: s => s },
    '../../localized-display': { refreshLocalizedNames() {}, renderLocalizedName: (_k, n) => n },
    '../dim-search': { triggerDimSearch() {} },
    '../grade-format': { formatRollDisplayGrade: ({ activeGrade }) => ({ displayGrade: activeGrade, displayRollGrade: activeGrade, hasHigherPotential: false }) },
    '../normalize': { cleanPerkName: s => (s || '').toLowerCase().trim(), normName: s => (s || '').toLowerCase().trim() },
    '../sheet-scoring': {
      scoreSheetWeapon: sheetW => {
        evalCalls.push(sheetW.name);
        return { result: { grade: sheetW.tier, upgradeAvailable: false, isOmniRoll: false, isPerfect5of5: false }, potentialGrade: sheetW.tier };
      },
    },
    '../state': {
      contentState: shoppingState,
      expandedShoppingCards: new Set(),
      getScoringContext: () => ({}),
      playerVaultInventory,
      weaponDataMap,
    },
    '../weapon-lookup': {
      findAegisWeapon: name => shoppingState.aegisSheetDb.weapons[name.toLowerCase()] || null,
    },
  };

  function makeCard(name) {
    const listeners = new Map();
    const chevron = { textContent: '▶' };
    let bodyEl = null;
    const header = {
      addEventListener: (type, cb) => listeners.set(type, cb),
      click: () => listeners.get('click')?.({ target: { closest: () => null } }),
    };
    return {
      classList: makeClassList(),
      getAttribute: attr => attr === 'data-shopping-name' ? name : null,
      querySelector: sel => ({
        '.aegis-shopping-card-header': header,
        '.aegis-shopping-chevron': chevron,
        '.aegis-shopping-card-body': bodyEl,
      })[sel] || null,
      appendChild: el => { bodyEl = el; },
      header,
      chevron,
      getBody: () => bodyEl,
    };
  }

  const primaryCard = makeCard('Primary Weapon');
  const missingCard = makeCard('Missing Weapon');
  const resultsContainer = {
    innerHTML: '',
    scrollTop: 0,
    querySelectorAll: sel => sel === '.aegis-shopping-card' ? [primaryCard, missingCard] : [],
  };

  const doc = {
    querySelector: () => null,
    createElement: () => {
      let html = '';
      return {
        set innerHTML(v) { html = v; },
        get innerHTML() { return html; },
        get firstElementChild() {
          const el = {
            html,
            removed: false,
            remove() { this.removed = true; },
            querySelectorAll: () => [],
          };
          return el;
        },
      };
    },
  };

  const mod = { exports: {} };
  vm.runInNewContext(transpileFile('src/content/explorer/shopping-tab.ts'), {
    module: mod,
    exports: mod.exports,
    document: doc,
    require: spec => {
      if (Object.prototype.hasOwnProperty.call(mocks, spec)) return mocks[spec];
      throw new Error(`Unexpected require in shopping-tab test: ${spec}`);
    },
  });

  let rerenderCount = 0;
  mod.exports.renderShoppingTab(resultsContainer, 0, shoppingState.aegisSheetDb, {
    onRerender: () => { rerenderCount++; },
    showTooltipForElement: () => false,
  });

  // Collapsed initial render evaluates Primary Weapon once and does NOT evaluate Alt Weapon
  assert.deepEqual(evalCalls, ['Primary Weapon'], 'collapsed render must evaluate owned weapon once and skip alternatives');
  assert.equal(resultsContainer.innerHTML.includes('aegis-shopping-card-body'), false, 'collapsed cards must not render bodies');

  // Expanding Primary Weapon toggles in place without onRerender and evaluates Alt Weapon lazily
  primaryCard.header.click();
  assert.equal(rerenderCount, 0, 'expand must not trigger full tab onRerender');
  assert.ok(primaryCard.classList.contains('expanded'));
  assert.equal(primaryCard.chevron.textContent, '▼');
  assert.ok(primaryCard.getBody(), 'expand must append card body');
  assert.ok(primaryCard.getBody().html.includes('Alt Weapon'));
  assert.deepEqual(evalCalls, ['Primary Weapon', 'Alt Weapon'], 'primary copy evaluation must be served from cache; alt evaluated once on expand');

  // Collapsing Primary Weapon removes only its body and still never calls onRerender
  const insertedBody = primaryCard.getBody();
  primaryCard.header.click();
  assert.equal(rerenderCount, 0, 'collapse must not trigger full tab onRerender');
  assert.ok(!primaryCard.classList.contains('expanded'));
  assert.equal(primaryCard.chevron.textContent, '▶');
  assert.equal(insertedBody.removed, true, 'collapse must remove card body element');

  console.log('Passed: shopping-tab per-render cache, skipped collapsed alternative scoring, and in-place lazy toggle.');
}
