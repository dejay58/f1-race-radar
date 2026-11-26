/** Minimaler Stub: die Logik nutzt nur Platform.OS. */
module.exports = {
  __esModule: true,
  Platform: { OS: 'ios', select: (o) => (o && o.ios !== undefined ? o.ios : o && o.default) },
};
