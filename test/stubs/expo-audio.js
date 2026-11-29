/** Minimaler Stub: Audio-Sitzung und Abspieler (Node hat kein iOS-Audio). */
const modus = {};
module.exports = {
  __esModule: true,
  __modus: modus,
  setAudioModeAsync: async (m) => { Object.assign(modus, m || {}); },
  createAudioPlayer: () => ({ play: () => {}, pause: () => {}, remove: () => {}, volume: 0 }),
  useAudioPlayer: () => ({ play: () => {}, pause: () => {}, remove: () => {} }),
};
