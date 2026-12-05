/**
 * Minimaler Stub, damit die reine Erinnerungslogik unter Node testbar ist.
 *
 * U30 (05.12.2026): Berechtigungsstand und Zaehlungen sind jetzt STEUERBAR,
 * damit geprüft werden kann, dass `flaggenMeldung()` die Berechtigung wirklich
 * NACHFRAGT. Vorher lieferte der Stub immer „erteilt" und hätte den Fehler
 * durchgewinkt. Standard bleibt „erteilt", damit die bestehenden Prüfungen
 * unverändert gelten.
 */
const zustand = {
  granted: true,
  status: 2,
  nachFrage: true,
  anfragen: 0,
  geplant: [],
  fehler: null,
};

module.exports = {
  __esModule: true,
  __zustand: zustand,
  /** Test-Helfer: Zustand setzen und Zähler leeren. */
  __reset(ueber) {
    zustand.granted = true;
    zustand.status = 2;
    zustand.nachFrage = true;
    zustand.anfragen = 0;
    zustand.geplant = [];
    zustand.fehler = null;
    Object.assign(zustand, ueber || {});
  },
  AndroidImportance: { NONE: 0, MIN: 1, LOW: 2, DEFAULT: 3, HIGH: 4, MAX: 5 },
  IosAuthorizationStatus: { NOT_DETERMINED: 0, DENIED: 1, AUTHORIZED: 2, PROVISIONAL: 3, EPHEMERAL: 4 },
  SchedulableTriggerInputTypes: { DATE: 'date', TIME_INTERVAL: 'timeInterval', CALENDAR: 'calendar' },
  setNotificationHandler() {},
  setNotificationChannelAsync: async () => undefined,
  setNotificationCategoryAsync: async () => undefined,
  getPermissionsAsync: async () => ({ status: zustand.status, granted: zustand.granted, canAlerts: zustand.granted }),
  requestPermissionsAsync: async () => {
    zustand.anfragen += 1;
    return { status: zustand.nachFrage ? 2 : 1, granted: zustand.nachFrage, canAlerts: zustand.nachFrage };
  },
  scheduleNotificationAsync: async (anfrage) => {
    if (zustand.fehler) throw new Error(zustand.fehler);
    zustand.geplant.push(anfrage);
    return 'stub-id-' + zustand.geplant.length;
  },
  cancelScheduledNotificationAsync: async () => undefined,
  cancelAllScheduledNotificationsAsync: async () => undefined,
  getAllScheduledNotificationsAsync: async () => [],
};
