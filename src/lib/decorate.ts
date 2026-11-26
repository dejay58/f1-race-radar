/**
 * Verbindet den rohen Kalender mit den Einstellungen des Benutzers:
 * Vorlaufzeit je Session, Erinnerung ein/aus (inkl. Einzel-Ausnahmen) und die
 * Regel „Trainings nur anzeigen".
 */

import { leadMinutesFor, shouldRemind } from './notifications';
import type { CalendarPayload } from './calendar';
import type { Settings, Session } from './types';

export function decorateSession(session: Session, settings: Settings): Session {
  const override = settings.reminderOverrides?.[session.uid];
  const base = override ?? true;
  // Trainings folgen dem globalen Schalter, lassen sich aber einzeln per Glocke aktivieren
  const practiceRule = session.kind !== 'practice' || settings.notifyPractice || override === true;
  return {
    ...session,
    leadMinutes: leadMinutesFor(session.kind, settings),
    reminderEnabled: base && practiceRule,
  };
}

export function decorate(payload: CalendarPayload, settings: Settings): CalendarPayload {
  return {
    ...payload,
    weekends: payload.weekends.map((w) => ({
      ...w,
      sessions: w.sessions.map((s) => decorateSession(s, settings)),
    })),
  };
}

export { shouldRemind };
