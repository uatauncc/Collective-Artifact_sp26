/* ===== OnTime Maps — Main App ===== */
import './index.css';
import { StorageService } from './storage.js';
import { MapManager } from './map.js';
import { CalendarManager } from './calendar.js';
import { AlarmEngine } from './alarms.js';
import {
  formatTime12, formatDuration, getCountdownText, formatDateShort,
  isSameDay, generateId, buildGoogleCalendarUrl, getEventStart, getEventEnd,
  TRANSPORT_MODES, DEFAULT_BUFFER_MINUTES,
} from './utils.js';

class OnTimeMapsApp {
  constructor() {
    this.storage = new StorageService();
    this.mapMgr = new MapManager();
    this.calendarMgr = null;
    this.alarmEngine = null;
    this.selectedTransport = 'DRIVING';
    this.countdownInterval = null;
    this.editingEventId = null;
  }

  init() {
    const apiKey = this.storage.getApiKey();
    if (!apiKey) { this.renderSetup(); } else { this.loadApp(apiKey); }
  }

  /* ========== Setup Screen ========== */

  renderSetup() {
    document.getElementById('app').innerHTML = `
      <div class="setup-screen">
        <div class="setup-card">
          <div class="setup-logo">⏰</div>
          <h1>OnTime Maps</h1>
          <p class="subtitle">Never be late again</p>
          <div class="setup-error" id="setup-error"></div>
          <div class="setup-form">
            <label for="api-key-input">Google Maps API Key</label>
            <input class="input" type="text" id="api-key-input"
              placeholder="AIzaSy..." autocomplete="off" spellcheck="false" />
            <p class="help-text">
              Need a key? <a href="https://developers.google.com/maps/documentation/javascript/get-api-key"
              target="_blank" rel="noopener">Get one free from Google →</a><br/>
              Enable: Maps JavaScript API, Directions API, Places API
            </p>
            <button class="btn btn-primary" id="setup-submit">Get Started 🚀</button>
          </div>
        </div>
      </div>`;
    document.getElementById('setup-submit').addEventListener('click', () => this.handleSetup());
    document.getElementById('api-key-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.handleSetup();
    });
  }

  async handleSetup() {
    const input = document.getElementById('api-key-input');
    const errorEl = document.getElementById('setup-error');
    const key = input.value.trim();
    if (!key) { errorEl.textContent = 'Please enter your Google Maps API key.'; errorEl.style.display = 'block'; return; }
    const btn = document.getElementById('setup-submit');
    btn.textContent = 'Loading...'; btn.disabled = true;
    try {
      await MapManager.loadScript(key);
      this.storage.setApiKey(key);
      this.loadApp(key);
    } catch (err) {
      errorEl.textContent = err.message || 'Failed to load Google Maps.';
      errorEl.style.display = 'block';
      btn.textContent = 'Get Started 🚀'; btn.disabled = false;
    }
  }

  /* ========== Main App ========== */

  async loadApp(apiKey) {
    try { await MapManager.loadScript(apiKey); } catch { this.storage.setApiKey(''); this.renderSetup(); return; }
    this.renderMainLayout();
    this.initMap();
    this.initCalendar();
    this.initAlarms();
    this.initEventListeners();
    this.refreshAll();
    this.startCountdown();
  }

  renderMainLayout() {
    document.getElementById('app').innerHTML = `
      <div class="app-layout">
        <aside class="sidebar">
          <div class="sidebar-header">
            <h1 class="logo">⏰ OnTime</h1>
            <button class="add-event-btn" id="add-event-btn" title="Add Event">+</button>
          </div>
          <div class="sidebar-body">
            <div id="departure-card-container"></div>
            <div id="day-planner-container"></div>
            <div id="calendar-container" class="calendar-section"></div>
            <div id="events-list-container" class="events-section"></div>
          </div>
        </aside>
        <main class="map-container">
          <div id="google-map"></div>
          <div class="map-overlay-top">
            <div class="map-search-bar">
              <span class="search-icon">🔍</span>
              <input class="input" id="map-search" type="text" placeholder="Search a place..." autocomplete="off" />
            </div>
            <div class="transport-selector" id="transport-selector">
              ${Object.entries(TRANSPORT_MODES).map(([key, m]) =>
                `<button class="transport-btn ${key === 'DRIVING' ? 'active' : ''}" data-mode="${key}" title="${m.label}">${m.icon}</button>`
              ).join('')}
            </div>
          </div>
          <div id="route-info-container"></div>
        </main>
      </div>

      <!-- Event Form Modal -->
      <div class="modal-overlay hidden" id="event-modal">
        <div class="modal">
          <div class="modal-header">
            <h2 id="modal-title">Add Event</h2>
            <button class="modal-close" id="modal-close">✕</button>
          </div>
          <div class="modal-body">
            <div class="form-group">
              <label for="event-title">Event Title</label>
              <input class="input" id="event-title" type="text" placeholder="Team standup, Dentist, etc." />
            </div>
            <div class="form-group">
              <label for="event-location">Location</label>
              <input class="input" id="event-location" type="text" placeholder="Start typing an address..." autocomplete="off" />
            </div>
            <div class="form-group">
              <label for="event-date">Date</label>
              <input class="input" id="event-date" type="date" />
            </div>
            <div class="form-row">
              <div class="form-group">
                <label for="event-start-time">Start Time</label>
                <input class="input" id="event-start-time" type="time" />
              </div>
              <div class="form-group">
                <label for="event-end-time">End Time</label>
                <input class="input" id="event-end-time" type="time" />
              </div>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label for="event-transport">Transportation</label>
                <select class="input" id="event-transport">
                  ${Object.entries(TRANSPORT_MODES).map(([key, m]) =>
                    `<option value="${key}">${m.icon} ${m.label}</option>`
                  ).join('')}
                </select>
              </div>
              <div class="form-group">
                <label for="event-buffer">Prep Time (min)</label>
                <input class="input" id="event-buffer" type="number" min="0" max="120" value="${DEFAULT_BUFFER_MINUTES}" />
              </div>
            </div>
          </div>
          <div class="modal-footer">
            <button class="btn btn-secondary" id="modal-cancel">Cancel</button>
            <button class="btn btn-danger hidden" id="modal-delete">Delete</button>
            <button class="btn btn-primary" id="modal-save">Save Event</button>
          </div>
        </div>
      </div>

      <!-- Alarm Overlay -->
      <div class="alarm-overlay hidden" id="alarm-overlay">
        <div class="alarm-card">
          <div class="alarm-icon">🔔</div>
          <h2 id="alarm-title">Time to Leave!</h2>
          <p class="alarm-event" id="alarm-event-name"></p>
          <p class="alarm-detail" id="alarm-detail"></p>
          <div class="alarm-actions">
            <button class="btn btn-secondary" id="alarm-snooze">Snooze 5 min</button>
            <button class="btn btn-primary" id="alarm-dismiss">Got it!</button>
          </div>
        </div>
      </div>`;
  }

  initMap() {
    this.mapMgr.init(document.getElementById('google-map'));
    this.mapMgr.attachAutocomplete(document.getElementById('map-search'), (place) => {
      this.mapMgr.panTo(place.lat, place.lng);
    });
  }

  initCalendar() {
    this.calendarMgr = new CalendarManager(
      document.getElementById('calendar-container'),
      (date) => { this.renderEventsList(date); this.renderDayPlanner(date); }
    );
  }

  initAlarms() {
    this.alarmEngine = new AlarmEngine(this.storage, (event, tier) => {
      this.showAlarmOverlay(event, tier);
    });
    this.alarmEngine.start();
  }

  initEventListeners() {
    document.getElementById('add-event-btn').addEventListener('click', () => this.openEventModal());
    document.getElementById('modal-close').addEventListener('click', () => this.closeEventModal());
    document.getElementById('modal-cancel').addEventListener('click', () => this.closeEventModal());
    document.getElementById('modal-save').addEventListener('click', () => this.saveEvent());
    document.getElementById('modal-delete').addEventListener('click', () => this.deleteEvent());
    document.getElementById('event-modal').addEventListener('click', (e) => {
      if (e.target.classList.contains('modal-overlay')) this.closeEventModal();
    });

    this._locationCoords = null;
    this.mapMgr.attachAutocomplete(document.getElementById('event-location'), (place) => {
      this._locationCoords = { lat: place.lat, lng: place.lng };
      document.getElementById('event-location').value = place.address;
    });

    document.getElementById('transport-selector').addEventListener('click', (e) => {
      const btn = e.target.closest('.transport-btn');
      if (!btn) return;
      document.querySelectorAll('.transport-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      this.selectedTransport = btn.dataset.mode;
      this.refreshRoute();
    });

    document.getElementById('alarm-dismiss').addEventListener('click', () => this.dismissCurrentAlarm());
    document.getElementById('alarm-snooze').addEventListener('click', () => this.snoozeCurrentAlarm());

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { this.closeEventModal(); this.hideAlarmOverlay(); }
    });
  }

  /* ========== Event CRUD ========== */

  openEventModal(eventId = null) {
    this.editingEventId = eventId;
    const modal = document.getElementById('event-modal');
    const title = document.getElementById('modal-title');
    const deleteBtn = document.getElementById('modal-delete');

    if (eventId) {
      const event = this.storage.getEvent(eventId);
      if (!event) return;
      title.textContent = 'Edit Event';
      deleteBtn.classList.remove('hidden');
      document.getElementById('event-title').value = event.title;
      document.getElementById('event-location').value = event.location || '';
      // Support both old and new data model
      const start = event.startDateTime || event.dateTime || '';
      document.getElementById('event-date').value = start.split('T')[0] || '';
      document.getElementById('event-start-time').value = start.split('T')[1]?.slice(0, 5) || '';
      const end = event.endDateTime || '';
      document.getElementById('event-end-time').value = end.split('T')[1]?.slice(0, 5) || '';
      document.getElementById('event-transport').value = event.transportMode || 'DRIVING';
      document.getElementById('event-buffer').value = event.bufferMinutes ?? DEFAULT_BUFFER_MINUTES;
      this._locationCoords = event.coords || null;
    } else {
      title.textContent = 'Add Event';
      deleteBtn.classList.add('hidden');
      document.getElementById('event-title').value = '';
      document.getElementById('event-location').value = '';
      document.getElementById('event-date').value = '';
      document.getElementById('event-start-time').value = '';
      document.getElementById('event-end-time').value = '';
      document.getElementById('event-transport').value = 'DRIVING';
      document.getElementById('event-buffer').value = DEFAULT_BUFFER_MINUTES;
      this._locationCoords = null;
    }

    modal.classList.remove('hidden');
    document.getElementById('event-title').focus();
  }

  closeEventModal() {
    document.getElementById('event-modal').classList.add('hidden');
    this.editingEventId = null;
    this._locationCoords = null;
  }

  saveEvent() {
    const title = document.getElementById('event-title').value.trim();
    const location = document.getElementById('event-location').value.trim();
    const date = document.getElementById('event-date').value;
    const startTime = document.getElementById('event-start-time').value;
    const endTime = document.getElementById('event-end-time').value;
    const transport = document.getElementById('event-transport').value;
    const buffer = parseInt(document.getElementById('event-buffer').value) || DEFAULT_BUFFER_MINUTES;

    if (!title) { alert('Please enter an event title.'); return; }
    if (!date || !startTime) { alert('Please select a date and start time.'); return; }

    const eventData = {
      title,
      location,
      coords: this._locationCoords,
      startDateTime: `${date}T${startTime}`,
      endDateTime: endTime ? `${date}T${endTime}` : null,
      dateTime: `${date}T${startTime}`, // backward compat
      transportMode: transport,
      bufferMinutes: buffer,
    };

    if (this.editingEventId) {
      this.storage.updateEvent(this.editingEventId, eventData);
    } else {
      eventData.id = generateId();
      this.storage.addEvent(eventData);
    }

    this.closeEventModal();
    this.refreshAll();
  }

  deleteEvent() {
    if (!this.editingEventId) return;
    if (confirm('Delete this event?')) {
      this.storage.deleteEvent(this.editingEventId);
      this.closeEventModal();
      this.refreshAll();
    }
  }

  /* ========== Refresh UI ========== */

  refreshAll() {
    const events = this.storage.getEvents();
    this.calendarMgr.setEvents(events);
    this.mapMgr.setEventMarkers(events);
    const selectedDate = this.calendarMgr.selectedDate;
    this.renderEventsList(selectedDate);
    this.renderDayPlanner(selectedDate);
    this.updateDepartureCard();
    this.refreshRoute();
    this.calcBetweenRoutes(selectedDate);
  }

  renderEventsList(filterDate = null) {
    const container = document.getElementById('events-list-container');
    const events = this.storage.getEvents();
    const now = new Date();
    const dateToShow = filterDate || now;

    const filtered = events
      .filter(e => isSameDay(getEventStart(e), dateToShow))
      .sort((a, b) => getEventStart(a) - getEventStart(b));

    const dateLabel = isSameDay(dateToShow, now) ? 'Today' : formatDateShort(dateToShow);
    let html = `<h3>${dateLabel}'s Events</h3>`;

    if (filtered.length === 0) {
      html += `<div class="no-events-card"><div class="icon">📭</div><p>No events ${isSameDay(dateToShow, now) ? 'today' : 'on this day'}</p></div>`;
    } else {
      filtered.forEach(event => {
        const startDt = getEventStart(event);
        const endDt = getEventEnd(event);
        const mode = TRANSPORT_MODES[event.transportMode] || TRANSPORT_MODES.DRIVING;
        const gcalUrl = buildGoogleCalendarUrl(event);
        const hasEnd = event.endDateTime;

        html += `
          <div class="event-item" data-event-id="${event.id}">
            <div class="event-time-badge">
              <div class="time">${formatTime12(startDt)}</div>
              ${hasEnd ? `<div class="period">${formatTime12(endDt)}</div>` : ''}
            </div>
            <div class="event-details">
              <div class="title">${event.title}</div>
              <div class="location">${event.location || 'No location'}</div>
              <a class="gcal-link" href="${gcalUrl}" target="_blank" rel="noopener" onclick="event.stopPropagation()">📅 Add to Google Calendar</a>
            </div>
            <span class="event-transport" title="${mode.label}">${mode.icon}</span>
            <div class="event-actions">
              <button title="Edit" data-edit="${event.id}">✏️</button>
              <button title="Show on map" data-show="${event.id}">📍</button>
            </div>
          </div>`;
      });
    }

    container.innerHTML = html;

    container.querySelectorAll('[data-edit]').forEach(btn => {
      btn.addEventListener('click', (e) => { e.stopPropagation(); this.openEventModal(btn.dataset.edit); });
    });
    container.querySelectorAll('[data-show]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const ev = this.storage.getEvent(btn.dataset.show);
        if (ev?.coords) { this.mapMgr.panTo(ev.coords.lat, ev.coords.lng); this.showRouteForEvent(ev); }
      });
    });
    container.querySelectorAll('.event-item').forEach(item => {
      item.addEventListener('click', () => {
        const ev = this.storage.getEvent(item.dataset.eventId);
        if (ev?.coords) { this.mapMgr.panTo(ev.coords.lat, ev.coords.lng); this.showRouteForEvent(ev); }
      });
    });
  }

  /* ========== Day Planner ========== */

  renderDayPlanner(date = null) {
    const container = document.getElementById('day-planner-container');
    const now = new Date();
    const dateToShow = date || now;
    const plan = this.alarmEngine.getDayPlan(dateToShow);

    if (plan.length < 2) { container.innerHTML = ''; return; } // Only show if 2+ events

    const dateLabel = isSameDay(dateToShow, now) ? "Today" : formatDateShort(dateToShow);
    let html = `<div class="day-planner"><h3>📋 ${dateLabel}'s Plan</h3><div class="plan-timeline">`;

    plan.forEach((step, i) => {
      if (step.type === 'event') {
        const e = step.event;
        const start = getEventStart(e);
        const end = getEventEnd(e);
        html += `
          <div class="plan-event">
            <div class="plan-dot"></div>
            <div class="plan-event-content">
              <div class="plan-event-time">${formatTime12(start)}${e.endDateTime ? ' – ' + formatTime12(end) : ''}</div>
              <div class="plan-event-title">${e.title}</div>
              <div class="plan-event-loc">${e.location || ''}</div>
            </div>
          </div>`;
      } else if (step.type === 'travel') {
        const mode = TRANSPORT_MODES[step.to.transportMode] || TRANSPORT_MODES.DRIVING;
        const travelText = step.travelMin > 0 ? formatDuration(step.travelMin) : 'Calculating...';
        const freeText = step.freeMin > 0 ? formatDuration(step.freeMin) : '';
        html += `
          <div class="plan-travel ${step.tight ? 'plan-travel-tight' : ''}">
            <div class="plan-travel-line"></div>
            <div class="plan-travel-content">
              <div class="plan-travel-info">
                ${mode.icon} ${travelText} travel
                ${step.bufferMin ? ` + ${step.bufferMin}min prep` : ''}
              </div>
              <div class="plan-travel-leave">Leave by ${formatTime12(step.leaveBy)}</div>
              ${step.tight ? '<div class="plan-travel-warning">⚠️ Tight schedule!</div>' : ''}
              ${freeText && !step.tight ? `<div class="plan-travel-free">☕ ${freeText} free</div>` : ''}
            </div>
          </div>`;
      }
    });

    html += '</div></div>';
    container.innerHTML = html;
  }

  /** Calculate routes between consecutive events for the day planner */
  async calcBetweenRoutes(date = null) {
    const now = new Date();
    const dateToShow = date || now;
    const events = this.storage.getEvents()
      .filter(e => isSameDay(getEventStart(e), dateToShow))
      .sort((a, b) => getEventStart(a) - getEventStart(b));

    for (let i = 0; i < events.length - 1; i++) {
      const from = events[i];
      const to = events[i + 1];
      if (!from.coords || !to.coords) continue;
      try {
        const result = await this.mapMgr.calcRoute(
          { lat: from.coords.lat, lng: from.coords.lng },
          { lat: to.coords.lat, lng: to.coords.lng },
          to.transportMode || 'DRIVING'
        );
        if (result) {
          this.alarmEngine.setBetweenTravelDuration(from.id, to.id, result.durationMinutes);
        }
      } catch { /* skip failed routes */ }
    }
    this.renderDayPlanner(dateToShow);
  }

  /* ========== Departure Card ========== */

  updateDepartureCard() {
    const container = document.getElementById('departure-card-container');
    const info = this.alarmEngine.getNextDepartureInfo();

    if (!info) {
      container.innerHTML = `<div class="no-events-card"><div class="icon">✅</div><p>No upcoming events</p><p style="font-size:12px;color:var(--text-muted);margin-top:4px;">Add an event to get started</p></div>`;
      return;
    }

    const { event, leaveBy, travelMinutes, urgency } = info;
    const mode = TRANSPORT_MODES[event.transportMode] || TRANSPORT_MODES.DRIVING;
    const startDt = getEventStart(event);
    const endDt = getEventEnd(event);
    const hasEnd = event.endDateTime;

    container.innerHTML = `
      <div class="departure-card urgency-${urgency}">
        <div class="departure-label">Next Up</div>
        <div class="departure-title">${event.title}</div>
        <div class="departure-time">${formatDateShort(startDt)} at ${formatTime12(startDt)}${hasEnd ? ' – ' + formatTime12(endDt) : ''}</div>
        <div class="departure-meta">
          <div class="departure-row"><span class="icon">🚪</span><span class="label">Leave by</span><span class="value">${formatTime12(leaveBy)}</span></div>
          <div class="departure-row"><span class="icon">${mode.icon}</span><span class="label">Travel</span><span class="value">${travelMinutes > 0 ? formatDuration(travelMinutes) : 'Calculating...'}</span></div>
          <div class="departure-row"><span class="icon">⏱️</span><span class="label">Prep buffer</span><span class="value">${event.bufferMinutes || DEFAULT_BUFFER_MINUTES} min</span></div>
        </div>
        <div class="countdown-value" id="departure-countdown"></div>
      </div>`;
  }

  startCountdown() {
    if (this.countdownInterval) clearInterval(this.countdownInterval);
    this.countdownInterval = setInterval(() => {
      const info = this.alarmEngine.getNextDepartureInfo();
      const el = document.getElementById('departure-countdown');
      if (!el || !info) return;
      if (info.countdownToLeave <= 0) {
        el.textContent = '🚨 Leave NOW!';
        el.style.animation = 'countdown-pulse 1s ease-in-out infinite';
      } else {
        el.textContent = `Depart in ${getCountdownText(info.countdownToLeave)}`;
        el.style.animation = '';
      }
      const card = el.closest('.departure-card');
      if (card) card.className = `departure-card urgency-${info.urgency}`;
    }, 1000);
  }

  /* ========== Route ========== */

  async showRouteForEvent(event) {
    if (!event.coords) return;
    try {
      const result = await this.mapMgr.showRouteToEvent({ ...event, transportMode: this.selectedTransport });
      if (result) {
        this.alarmEngine.setTravelDuration(event.id, result.durationMinutes);
        this.showRouteInfo(result);
        this.updateDepartureCard();
      }
    } catch (err) { console.warn('Route error:', err); }
  }

  async refreshRoute() {
    const nextEvent = this.alarmEngine.getNextEvent();
    if (nextEvent?.coords) await this.showRouteForEvent(nextEvent);
  }

  showRouteInfo(route) {
    const container = document.getElementById('route-info-container');
    container.innerHTML = `
      <div class="route-info-bar">
        <div class="stat"><div class="value">${route.durationText}</div><div class="label">Travel Time</div></div>
        <div class="divider"></div>
        <div class="stat"><div class="value">${route.distanceText}</div><div class="label">Distance</div></div>
        <div class="divider"></div>
        <button class="directions-btn" id="open-gmaps-btn">Open in Maps ↗</button>
      </div>`;
    document.getElementById('open-gmaps-btn').addEventListener('click', () => {
      window.open(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(route.endAddress)}&travelmode=${this.selectedTransport.toLowerCase()}`, '_blank');
    });
  }

  /* ========== Alarm Overlay ========== */

  showAlarmOverlay(event, tier) {
    this._currentAlarmEvent = event;
    this._currentAlarmTier = tier;
    document.getElementById('alarm-title').textContent = tier.minutesBefore === 0 ? 'Time to Leave!' : tier.label;
    document.getElementById('alarm-event-name').textContent = event.title;
    document.getElementById('alarm-detail').textContent = event.location ? `📍 ${event.location}` : 'Get ready to head out!';
    document.getElementById('alarm-overlay').classList.remove('hidden');
  }

  hideAlarmOverlay() { document.getElementById('alarm-overlay').classList.add('hidden'); }

  dismissCurrentAlarm() {
    if (this._currentAlarmEvent && this._currentAlarmTier)
      this.alarmEngine.dismiss(this._currentAlarmEvent.id, this._currentAlarmTier.minutesBefore);
    this.hideAlarmOverlay();
  }

  snoozeCurrentAlarm() {
    if (this._currentAlarmEvent && this._currentAlarmTier)
      this.alarmEngine.snooze(this._currentAlarmEvent.id, this._currentAlarmTier.minutesBefore, 5);
    this.hideAlarmOverlay();
  }
}

const app = new OnTimeMapsApp();
app.init();
