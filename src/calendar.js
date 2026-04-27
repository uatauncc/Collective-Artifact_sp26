/* ===== Calendar UI Module ===== */
import { isSameDay, formatDateISO } from './utils.js';

export class CalendarManager {
  constructor(containerEl, onDateSelect) {
    this.container = containerEl;
    this.onDateSelect = onDateSelect;
    this.currentMonth = new Date();
    this.selectedDate = new Date();
    this.events = [];
    this.render();
  }

  setEvents(events) {
    this.events = events;
    this.renderGrid();
  }

  render() {
    this.container.innerHTML = `
      <h3>Calendar</h3>
      <div class="calendar-nav">
        <button id="cal-prev" title="Previous month">◀</button>
        <h4 id="cal-month-label"></h4>
        <button id="cal-next" title="Next month">▶</button>
      </div>
      <div class="calendar-grid" id="cal-grid"></div>
    `;

    this.container.querySelector('#cal-prev').addEventListener('click', () => {
      this.currentMonth.setMonth(this.currentMonth.getMonth() - 1);
      this.renderGrid();
    });

    this.container.querySelector('#cal-next').addEventListener('click', () => {
      this.currentMonth.setMonth(this.currentMonth.getMonth() + 1);
      this.renderGrid();
    });

    this.renderGrid();
  }

  renderGrid() {
    const grid = this.container.querySelector('#cal-grid');
    const label = this.container.querySelector('#cal-month-label');
    const year = this.currentMonth.getFullYear();
    const month = this.currentMonth.getMonth();

    label.textContent = new Date(year, month).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

    const dayNames = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const daysInPrev = new Date(year, month, 0).getDate();
    const today = new Date();

    let html = dayNames.map(d => `<div class="calendar-day-name">${d}</div>`).join('');

    // Previous month days
    for (let i = firstDay - 1; i >= 0; i--) {
      html += `<div class="calendar-day other-month">${daysInPrev - i}</div>`;
    }

    // Current month days
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(year, month, d);
      const isToday = isSameDay(date, today);
      const isSelected = isSameDay(date, this.selectedDate);
      const hasEvent = this.events.some(e => isSameDay(new Date(e.dateTime), date));

      let cls = 'calendar-day';
      if (isToday) cls += ' today';
      if (isSelected) cls += ' selected';

      html += `<div class="${cls}" data-date="${formatDateISO(date)}">
        ${d}
        ${hasEvent ? '<div class="event-dot"></div>' : ''}
      </div>`;
    }

    // Next month days (fill remaining)
    const totalCells = firstDay + daysInMonth;
    const remaining = (7 - (totalCells % 7)) % 7;
    for (let d = 1; d <= remaining; d++) {
      html += `<div class="calendar-day other-month">${d}</div>`;
    }

    grid.innerHTML = html;

    // Click handlers
    grid.querySelectorAll('.calendar-day:not(.other-month)').forEach(el => {
      el.addEventListener('click', () => {
        const dateStr = el.dataset.date;
        if (dateStr) {
          this.selectedDate = new Date(dateStr + 'T00:00:00');
          this.renderGrid();
          if (this.onDateSelect) this.onDateSelect(this.selectedDate);
        }
      });
    });
  }
}
