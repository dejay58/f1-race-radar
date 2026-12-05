/** Minimaler Stub, damit flagSound.ts unter Node importierbar ist. */
module.exports = {
  __esModule: true,
  Asset: {
    fromModule: () => ({
      downloadAsync: async () => undefined,
      localUri: 'stub://flag.wav',
      uri: 'stub://flag.wav',
    }),
  },
};
