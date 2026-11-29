/** Minimaler Stub: Bildschirm-wach-Halter (läuft unter Node ohne iOS). */
const zustand = { anrufe: [], verfuegbar: true };
module.exports = {
  __esModule: true,
  __zustand: zustand,
  ExpoKeepAwakeTag: 'ExpoKeepAwakeDefaultTag',
  isAvailableAsync: async () => zustand.verfuegbar,
  activateKeepAwakeAsync: async (tag) => { zustand.anrufe.push('an:' + (tag || 'default')); },
  activateKeepAwake: async (tag) => { zustand.anrufe.push('an:' + (tag || 'default')); },
  deactivateKeepAwake: async (tag) => { zustand.anrufe.push('aus:' + (tag || 'default')); },
  useKeepAwake: () => {},
  addListener: () => ({ remove: () => {} }),
};
