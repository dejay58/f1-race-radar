/** Minimaler Stub: AsyncStorage als Speicher im Arbeitsspeicher. */
const mem = new Map();
const api = {
  getItem: async (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: async (k, v) => { mem.set(String(k), String(v)); },
  removeItem: async (k) => { mem.delete(String(k)); },
  clear: async () => { mem.clear(); },
};
module.exports = Object.assign({ __esModule: true, default: api, __mem: mem }, api);
