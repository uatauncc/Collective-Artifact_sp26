/* ===== Alarm Engine & Notifications ===== */
import { ALARM_TIERS, formatTime12, getCountdownText, getEventStart, getEventEnd, isSameDay, formatDuration, TRANSPORT_MODES } from './utils.js';

export class AlarmEngine {
  constructor(storage, onAlarmFire) {
    this.storage = storage;
    this.onAlarmFire = onAlarmFire; // callback(event, tier)
    this.intervalId = null;
    this.audioCtx = null;
    this.travelCache = {}; // eventId → durationMinutes
    this.betweenTravelCache = {}; // "fromId→toId" → durationMinutes
  }

  /** Start the alarm check loop (every 15 seconds) */
  start() {
    this.requestNotificationPermission();
    this.check(); // immediate first check
    this.intervalId = setInterval(() => this.check(), 15000);
  }

  stop() {
    if (this.intervalId) clearInterval(this.intervalId);
  }

  /** Set the cached travel duration for an event (from user's location) */
  setTravelDuration(eventId, minutes) {
    this.travelCache[eventId] = minutes;
  }

  /** Set cached travel between two consecutive events */
  setBetweenTravelDuration(fromId, toId, minutes) {
    this.betweenTravelCache[`${fromId}→${toId}`] = minutes;
  }

  getBetweenTravelDuration(fromId, toId) {
    return this.betweenTravelCache[`${fromId}→${toId}`] || 0;
  }

  /** Calculate the "leave by" timestamp for an event */
  getLeaveByTime(event) {
    const eventTime = getEventStart(event).getTime();
    const travelMin = this.travelCache[event.id] || 0;
    const bufferMin = event.bufferMinutes || 15;
    return eventTime - (travelMin + bufferMin) * 60000;
  }

  /** Main alarm check — runs every 15 seconds */
  check() {
    const now = Date.now();
    const events = this.storage.getEvents();

    events.forEach(event => {
      const leaveBy = this.getLeaveByTime(event);

      ALARM_TIERS.forEach(tier => {
        const alarmTime = leaveBy - tier.minutesBefore * 60000;

        // Should the alarm fire? (within a 30-second window, not dismissed, not snoozed)
        if (now >= alarmTime && now < alarmTime + 30000) {
          if (this.storage.isAlarmDismissed(event.id, tier.minutesBefore)) return;

          const snoozeUntil = this.storage.getSnooze(event.id, tier.minutesBefore);
          if (snoozeUntil && now < snoozeUntil) return;

          this.fireAlarm(event, tier);
        }
      });
    });
  }

  /** Fire an alarm — notification + sound + callback */
  fireAlarm(event, tier) {
    this.showNotification(event, tier);

    const settings = this.storage.getSettings();
    if (settings.soundEnabled) this.playAlarmSound();

    if (this.onAlarmFire) this.onAlarmFire(event, tier);
  }

  /** Request browser notification permission */
  async requestNotificationPermission() {
    if ('Notification' in window && Notification.permission === 'default') {
      await Notification.requestPermission();
    }
  }

  /** Show a browser push notification */
  showNotification(event, tier) {
    if ('Notification' in window && Notification.permission === 'granted') {
      const leaveByDate = new Date(this.getLeaveByTime(event));
      const body = tier.minutesBefore === 0
        ? `Leave now for ${event.location}!`
        : `${tier.label} — Leave by ${formatTime12(leaveByDate)}`;

      try {
        new Notification(`⏰ ${event.title}`, {
          body,
          icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">⏰</text></svg>',
          tag: `ontime-${event.id}-${tier.minutesBefore}`,
          requireInteraction: tier.minutesBefore === 0,
        });
      } catch { /* notification might fail in some contexts */ }
    }
  }

  /** Play a short alarm tone using Web Audio API */
  playAlarmSound() {
    try {
      if (!this.audioCtx) this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const ctx = this.audioCtx;

      const playTone = (freq, startTime, duration) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.value = freq;
        osc.type = 'sine';
        gain.gain.setValueAtTime(0.3, startTime);
        gain.gain.exponentialRampToValueAtTime(0.01, startTime + duration);
        osc.start(startTime);
        osc.stop(startTime + duration);
      };

      const now = ctx.currentTime;
      playTone(880, now, 0.15);
      playTone(1100, now + 0.18, 0.15);
      playTone(880, now + 0.4, 0.15);
      playTone(1100, now + 0.58, 0.15);
    } catch { /* audio might fail */ }
  }

  /** Dismiss an alarm tier for an event */
  dismiss(eventId, tierMinutes) {
    this.storage.dismissAlarm(eventId, tierMinutes);
  }

  /** Snooze an alarm for N minutes */
  snooze(eventId, tierMinutes, snoozeMin = 5) {
    const snoozeUntil = Date.now() + snoozeMin * 60000;
    this.storage.snoozeAlarm(eventId, tierMinutes, snoozeUntil);
  }

  /** Get the next upcoming event (soonest future start) */
  getNextEvent() {
    const now = Date.now();
    const events = this.storage.getEvents()
      .filter(e => getEventStart(e).getTime() > now)
      .sort((a, b) => getEventStart(a) - getEventStart(b));
    return events[0] || null;
  }

  /** Get info about the next event for the departure card */
  getNextDepartureInfo() {
    const event = this.getNextEvent();
    if (!event) return null;

    const now = Date.now();
    const eventTime = getEventStart(event).getTime();
    const travelMin = this.travelCache[event.id] || 0;
    const leaveBy = this.getLeaveByTime(event);
    const msUntilLeave = leaveBy - now;
    const msUntilEvent = eventTime - now;

    let urgency = 'green';
    if (msUntilLeave < 0) urgency = 'red';
    else if (msUntilLeave < 15 * 60000) urgency = 'orange';
    else if (msUntilLeave < 30 * 60000) urgency = 'yellow';

    return {
      event,
      leaveBy: new Date(leaveBy),
      travelMinutes: travelMin,
      countdownToLeave: msUntilLeave,
      countdownToEvent: msUntilEvent,
      urgency,
    };
  }

  /**
   * Build a full day plan for a given date.
   * Returns an array of plan steps: events + travel segments between them.
   * Each step: { type: 'event'|'travel', event?, from?, to?, travelMin?, leaveBy?, freeMin? }
   */
  getDayPlan(date) {
    const events = this.storage.getEvents()
      .filter(e => isSameDay(getEventStart(e), date))
      .sort((a, b) => getEventStart(a) - getEventStart(b));

    if (events.length === 0) return [];

    const plan = [];

    events.forEach((event, i) => {
      // Add travel segment from previous event (if any)
      if (i > 0) {
        const prev = events[i - 1];
        const prevEnd = getEventEnd(prev);
        const thisStart = getEventStart(event);
        const travelMin = this.getBetweenTravelDuration(prev.id, event.id);
        const bufferMin = event.bufferMinutes || 15;
        const leaveByMs = thisStart.getTime() - (travelMin + bufferMin) * 60000;
        const freeMin = (leaveByMs - prevEnd.getTime()) / 60000;

        plan.push({
          type: 'travel',
          from: prev,
          to: event,
          travelMin,
          bufferMin,
          leaveBy: new Date(leaveByMs),
          freeMin: Math.max(0, freeMin),
          tight: freeMin < 0,
        });
      }

      plan.push({ type: 'event', event });
    });

    return plan;
  }

  /** Get today's events sorted by start time */
  getTodayEvents() {
    const today = new Date();
    return this.storage.getEvents()
      .filter(e => isSameDay(getEventStart(e), today))
      .sort((a, b) => getEventStart(a) - getEventStart(b));
  }
}
