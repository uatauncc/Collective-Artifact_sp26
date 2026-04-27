/* ===== Time & Formatting Utilities ===== */

export function formatTime12(date) {
  if (!(date instanceof Date)) date = new Date(date);
  let h = date.getHours(), m = date.getMinutes();
  const p = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${String(m).padStart(2, '0')} ${p}`;
}

export function formatDuration(minutes) {
  if (minutes < 1) return '< 1 min';
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m > 0 ? `${h}h ${m}min` : `${h}h`;
}

export function getCountdownText(ms) {
  if (ms <= 0) return 'Now!';
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function formatDateShort(date) {
  if (!(date instanceof Date)) date = new Date(date);
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

export function formatDateISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isSameDay(a, b) {
  return a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
}

export function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/** Get the start time of an event (supports both old dateTime and new startDateTime) */
export function getEventStart(event) {
  return new Date(event.startDateTime || event.dateTime);
}

/** Get the end time of an event */
export function getEventEnd(event) {
  if (event.endDateTime) return new Date(event.endDateTime);
  const start = getEventStart(event);
  return new Date(start.getTime() + 60 * 60 * 1000); // default 1 hour
}

/** Build a Google Calendar "Add Event" URL */
export function buildGoogleCalendarUrl(event) {
  const start = getEventStart(event);
  const end = getEventEnd(event);
  const fmt = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${fmt(start)}/${fmt(end)}`,
    location: event.location || '',
    details: `Transport: ${event.transportMode}\nBuffer: ${event.bufferMinutes} min`,
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

export const TRANSPORT_MODES = {
  DRIVING:   { icon: '🚗', label: 'Drive',   google: 'DRIVING' },
  TRANSIT:   { icon: '🚌', label: 'Transit', google: 'TRANSIT' },
  WALKING:   { icon: '🚶', label: 'Walk',    google: 'WALKING' },
  BICYCLING: { icon: '🚲', label: 'Bike',    google: 'BICYCLING' },
};

export const DEFAULT_BUFFER_MINUTES = 15;

export const ALARM_TIERS = [
  { label: '1 hour before departure', minutesBefore: 60 },
  { label: '30 min before departure', minutesBefore: 30 },
  { label: '15 min before departure', minutesBefore: 15 },
  { label: 'Time to leave!', minutesBefore: 0 },
];
