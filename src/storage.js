/* ===== localStorage Persistence Layer ===== */

const KEYS = {
  API_KEY: 'ontime_api_key',
  EVENTS: 'ontime_events',
  SETTINGS: 'ontime_settings',
  DISMISSED: 'ontime_dismissed_alarms',
};

export class StorageService {
  /* --- API Key --- */
  getApiKey() {
    return localStorage.getItem(KEYS.API_KEY) || '';
  }

  setApiKey(key) {
    localStorage.setItem(KEYS.API_KEY, key);
  }

  /* --- Events --- */
  getEvents() {
    try {
      return JSON.parse(localStorage.getItem(KEYS.EVENTS)) || [];
    } catch { return []; }
  }

  saveEvents(events) {
    localStorage.setItem(KEYS.EVENTS, JSON.stringify(events));
  }

  addEvent(event) {
    const events = this.getEvents();
    events.push(event);
    this.saveEvents(events);
    return events;
  }

  updateEvent(id, updates) {
    const events = this.getEvents().map(e => e.id === id ? { ...e, ...updates } : e);
    this.saveEvents(events);
    return events;
  }

  deleteEvent(id) {
    const events = this.getEvents().filter(e => e.id !== id);
    this.saveEvents(events);
    return events;
  }

  getEvent(id) {
    return this.getEvents().find(e => e.id === id) || null;
  }

  /* --- Dismissed Alarms --- */
  getDismissedAlarms() {
    try {
      return JSON.parse(localStorage.getItem(KEYS.DISMISSED)) || {};
    } catch { return {}; }
  }

  dismissAlarm(eventId, tierMinutes) {
    const dismissed = this.getDismissedAlarms();
    if (!dismissed[eventId]) dismissed[eventId] = [];
    if (!dismissed[eventId].includes(tierMinutes)) dismissed[eventId].push(tierMinutes);
    localStorage.setItem(KEYS.DISMISSED, JSON.stringify(dismissed));
  }

  snoozeAlarm(eventId, tierMinutes, snoozeUntil) {
    const key = `ontime_snooze_${eventId}_${tierMinutes}`;
    localStorage.setItem(key, String(snoozeUntil));
  }

  getSnooze(eventId, tierMinutes) {
    const key = `ontime_snooze_${eventId}_${tierMinutes}`;
    const val = localStorage.getItem(key);
    return val ? Number(val) : 0;
  }

  isAlarmDismissed(eventId, tierMinutes) {
    const dismissed = this.getDismissedAlarms();
    return dismissed[eventId]?.includes(tierMinutes) || false;
  }

  /* --- Settings --- */
  getSettings() {
    try {
      return JSON.parse(localStorage.getItem(KEYS.SETTINGS)) || { bufferMinutes: 15, soundEnabled: true };
    } catch { return { bufferMinutes: 15, soundEnabled: true }; }
  }

  saveSettings(settings) {
    localStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
  }
}
