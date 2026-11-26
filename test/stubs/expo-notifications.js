/** Minimaler Stub, damit die reine Erinnerungslogik unter Node testbar ist. */
module.exports = {
  __esModule: true,
  AndroidImportance: { NONE: 0, MIN: 1, LOW: 2, DEFAULT: 3, HIGH: 4, MAX: 5 },
  IosAuthorizationStatus: { NOT_DETERMINED: 0, DENIED: 1, AUTHORIZED: 2, PROVISIONAL: 3, EPHEMERAL: 4 },
  SchedulableTriggerInputTypes: { DATE: 'date', TIME_INTERVAL: 'timeInterval', CALENDAR: 'calendar' },
  setNotificationHandler() {},
  setNotificationChannelAsync: async () => undefined,
  setNotificationCategoryAsync: async () => undefined,
  getPermissionsAsync: async () => ({ status: 2, granted: true, canAlerts: true }),
  requestPermissionsAsync: async () => ({ status: 2, granted: true, canAlerts: true }),
  scheduleNotificationAsync: async () => 'stub-id',
  cancelScheduledNotificationAsync: async () => undefined,
  cancelAllScheduledNotificationsAsync: async () => undefined,
  getAllScheduledNotificationsAsync: async () => [],
};
