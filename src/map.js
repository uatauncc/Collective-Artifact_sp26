/* ===== Google Maps Integration ===== */

export class MapManager {
  constructor() {
    this.map = null;
    this.directionsService = null;
    this.directionsRenderer = null;
    this.markers = [];
    this.userMarker = null;
    this.userPos = null;
    this.currentRoute = null;
    this.infoWindow = null;

    // Try to restore last known position from localStorage
    try {
      const saved = localStorage.getItem('ontime_user_pos');
      if (saved) this.userPos = JSON.parse(saved);
    } catch {}
  }

  /** Load the Google Maps JS API script dynamically */
  static loadScript(apiKey) {
    return new Promise((resolve, reject) => {
      if (window.google?.maps) { resolve(); return; }
      const script = document.createElement('script');
      script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places&callback=__gmInit`;
      script.async = true;
      script.onerror = () => reject(new Error('Failed to load Google Maps. Check your API key.'));
      window.__gmInit = () => { delete window.__gmInit; resolve(); };
      document.head.appendChild(script);
    });
  }

  /** Initialize the map in the given container element */
  init(containerEl) {
    const darkStyle = [
      { elementType: 'geometry', stylers: [{ color: '#1a1a2e' }] },
      { elementType: 'labels.text.stroke', stylers: [{ color: '#1a1a2e' }] },
      { elementType: 'labels.text.fill', stylers: [{ color: '#8a8aa8' }] },
      { featureType: 'administrative', elementType: 'geometry', stylers: [{ color: '#2a2a4a' }] },
      { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#222244' }] },
      { featureType: 'poi', elementType: 'labels.text.fill', stylers: [{ color: '#6a6a8a' }] },
      { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#1e3a2a' }] },
      { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#2c2c4c' }] },
      { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#1a1a3a' }] },
      { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#3a3a5c' }] },
      { featureType: 'transit', elementType: 'geometry', stylers: [{ color: '#222244' }] },
      { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0e1a2e' }] },
      { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#4a6a8a' }] },
    ];

    // Use saved position or a broad US view as initial center
    const initialCenter = this.userPos || { lat: 39.8283, lng: -98.5795 };
    const initialZoom = this.userPos ? 13 : 4;

    this.map = new google.maps.Map(containerEl, {
      center: initialCenter,
      zoom: initialZoom,
      styles: darkStyle,
      disableDefaultUI: true,
      zoomControl: true,
      zoomControlOptions: { position: google.maps.ControlPosition.RIGHT_CENTER },
      mapTypeControl: false,
      fullscreenControl: false,
      streetViewControl: false,
    });

    this.directionsService = new google.maps.DirectionsService();
    this.directionsRenderer = new google.maps.DirectionsRenderer({
      map: this.map,
      suppressMarkers: false,
      polylineOptions: {
        strokeColor: '#3b82f6',
        strokeOpacity: 0.85,
        strokeWeight: 5,
      },
    });

    this.infoWindow = new google.maps.InfoWindow();
    this.locateUser();
  }

  /** Try to get user's geolocation */
  locateUser() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.userPos = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        // Save for next visit
        localStorage.setItem('ontime_user_pos', JSON.stringify(this.userPos));
        this.map.setCenter(this.userPos);
        this.map.setZoom(13);

        if (this.userMarker) this.userMarker.setMap(null);
        this.userMarker = new google.maps.Marker({
          position: this.userPos,
          map: this.map,
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: 8,
            fillColor: '#3b82f6',
            fillOpacity: 1,
            strokeColor: '#ffffff',
            strokeWeight: 3,
          },
          title: 'You are here',
          zIndex: 100,
        });
      },
      (err) => {
        console.warn('Geolocation failed:', err.message);
        // If no saved position, stay at broad view — user can search their location
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 300000 }
    );
  }

  /** Calculate route and return { durationMinutes, distanceKm, durationText, distanceText } */
  calcRoute(origin, destination, travelMode = 'DRIVING') {
    return new Promise((resolve, reject) => {
      this.directionsService.route(
        {
          origin,
          destination,
          travelMode: google.maps.TravelMode[travelMode],
        },
        (result, status) => {
          if (status === 'OK') {
            this.directionsRenderer.setDirections(result);
            const leg = result.routes[0].legs[0];
            this.currentRoute = {
              durationMinutes: leg.duration.value / 60,
              distanceKm: leg.distance.value / 1000,
              durationText: leg.duration.text,
              distanceText: leg.distance.text,
              startAddress: leg.start_address,
              endAddress: leg.end_address,
            };
            resolve(this.currentRoute);
          } else {
            reject(new Error(`Directions failed: ${status}`));
          }
        }
      );
    });
  }

  /** Show route from user's location (or a given origin) to event coords */
  async showRouteToEvent(event) {
    if (!event.coords) return null;
    if (!this.userPos) { console.warn('User location not available for routing'); return null; }
    const origin = this.userPos;
    const destination = { lat: event.coords.lat, lng: event.coords.lng };
    try {
      return await this.calcRoute(origin, destination, event.transportMode || 'DRIVING');
    } catch (err) {
      console.warn('Route calculation failed:', err);
      return null;
    }
  }

  /** Clear route display */
  clearRoute() {
    this.directionsRenderer.setDirections({ routes: [] });
    this.currentRoute = null;
  }

  /** Add markers for events */
  setEventMarkers(events) {
    this.clearMarkers();
    events.forEach(event => {
      if (!event.coords) return;
      const marker = new google.maps.Marker({
        position: { lat: event.coords.lat, lng: event.coords.lng },
        map: this.map,
        title: event.title,
        icon: {
          path: google.maps.SymbolPath.BACKWARD_CLOSED_ARROW,
          scale: 6,
          fillColor: '#06b6d4',
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: 2,
        },
      });

      marker.addListener('click', () => {
        this.infoWindow.setContent(`
          <div style="color:#1a1a2e;padding:4px 2px;">
            <strong style="font-size:14px;">${event.title}</strong><br/>
            <span style="font-size:12px;color:#555;">${event.location || ''}</span>
          </div>
        `);
        this.infoWindow.open(this.map, marker);
      });

      this.markers.push(marker);
    });
  }

  clearMarkers() {
    this.markers.forEach(m => m.setMap(null));
    this.markers = [];
  }

  /** Attach Google Places Autocomplete to an input element */
  attachAutocomplete(inputEl, onPlaceChanged) {
    const autocomplete = new google.maps.places.Autocomplete(inputEl, {
      types: ['geocode', 'establishment'],
    });
    autocomplete.addListener('place_changed', () => {
      const place = autocomplete.getPlace();
      if (place.geometry) {
        onPlaceChanged({
          address: place.formatted_address || inputEl.value,
          lat: place.geometry.location.lat(),
          lng: place.geometry.location.lng(),
        });
      }
    });
    return autocomplete;
  }

  /** Pan the map to given coords */
  panTo(lat, lng, zoom = 15) {
    this.map.panTo({ lat, lng });
    if (zoom) this.map.setZoom(zoom);
  }
}
