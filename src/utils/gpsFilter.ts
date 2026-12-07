import { ActivityTrackPoint } from '../types';

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export interface GpsFilterResult {
  /** Whether the reading is clean enough to update the live player position on the map */
  acceptedForPosition: boolean;
  /** Whether the reading is accurate and distinct enough to append to the session route track */
  acceptedForTrack: boolean;
  /** Filtered/smoothed latitude */
  latitude: number;
  /** Filtered/smoothed longitude */
  longitude: number;
  /** Effective speed in km/h */
  speedKmH: number;
  /** Distance in km from last accepted track point */
  deltaFromLastTrackKm: number;
  /** Reason if rejected */
  rejectReason?: string;
}

/**
 * 2D Accuracy-Weighted GPS Kalman Filter & Outlier Rejector.
 * Eliminates Wi-Fi/cell-tower coarse jumps, stationary drift zigzags,
 * and urban multipath spikes that otherwise cut diagonally across city blocks.
 */
export class GpsKalmanFilter {
  private hasLock = false;
  private filteredLat = 0;
  private filteredLng = 0;
  private varianceM2 = 100;
  private lastPositionTs = 0;
  private lastAccuracyM = 999;

  public reset(): void {
    this.hasLock = false;
    this.filteredLat = 0;
    this.filteredLng = 0;
    this.varianceM2 = 100;
    this.lastPositionTs = 0;
    this.lastAccuracyM = 999;
  }

  public process(params: {
    rawLat: number;
    rawLng: number;
    accuracyMeters: number | null | undefined;
    rawSpeedMs: number | null | undefined;
    timestampMs: number;
    lastTrackPoint: ActivityTrackPoint | null;
  }): GpsFilterResult {
    const {
      rawLat,
      rawLng,
      accuracyMeters,
      rawSpeedMs,
      timestampMs,
      lastTrackPoint,
    } = params;

    const acc =
      typeof accuracyMeters === 'number' && isFinite(accuracyMeters) && accuracyMeters > 0
        ? accuracyMeters
        : 18;

    // 1. Reject coarse cell-tower / weak Wi-Fi fixes completely once locked
    const maxAllowedPosAccuracy = this.hasLock ? 42 : 65;
    if (acc > maxAllowedPosAccuracy) {
      return {
        acceptedForPosition: false,
        acceptedForTrack: false,
        latitude: this.hasLock ? this.filteredLat : rawLat,
        longitude: this.hasLock ? this.filteredLng : rawLng,
        speedKmH: 0,
        deltaFromLastTrackKm: 0,
        rejectReason: 'low_accuracy',
      };
    }

    // 2. Reject physically impossible multipath teleports from last filtered position
    const dtPosSec =
      this.lastPositionTs > 0
        ? Math.max(0.2, (timestampMs - this.lastPositionTs) / 1000)
        : 1;

    if (this.hasLock) {
      const jumpMeters =
        haversineDistanceKm(this.filteredLat, this.filteredLng, rawLat, rawLng) * 1000;
      const impliedSpeedKmH = (jumpMeters / dtPosSec) * 3.6;

      // Skater ceiling ~68 km/h for short bursts; sudden >35m jump in <2.5s is multipath noise
      if (jumpMeters > 35 && dtPosSec < 2.5) {
        return {
          acceptedForPosition: false,
          acceptedForTrack: false,
          latitude: this.filteredLat,
          longitude: this.filteredLng,
          speedKmH: 0,
          deltaFromLastTrackKm: 0,
          rejectReason: 'multipath_spike',
        };
      }
      if (impliedSpeedKmH > 75 && jumpMeters > 25) {
        return {
          acceptedForPosition: false,
          acceptedForTrack: false,
          latitude: this.filteredLat,
          longitude: this.filteredLng,
          speedKmH: 0,
          deltaFromLastTrackKm: 0,
          rejectReason: 'impossible_speed',
        };
      }
      // Reject sudden accuracy degradation jumping sideways (>22m jump when accuracy worsened >2.2x)
      if (acc > this.lastAccuracyM * 2.2 && jumpMeters > 22 && acc > 24) {
        return {
          acceptedForPosition: false,
          acceptedForTrack: false,
          latitude: this.filteredLat,
          longitude: this.filteredLng,
          speedKmH: 0,
          deltaFromLastTrackKm: 0,
          rejectReason: 'coarse_fallback_bounce',
        };
      }
    }

    // 3. Resolve current speed (m/s -> km/h)
    let speedKmH = 0;
    if (
      typeof rawSpeedMs === 'number' &&
      !isNaN(rawSpeedMs) &&
      isFinite(rawSpeedMs) &&
      rawSpeedMs >= 0
    ) {
      speedKmH = Math.round(rawSpeedMs * 3.6 * 10) / 10;
    }

    // 4. Kalman Prediction + Accuracy-Weighted Measurement Update
    if (!this.hasLock) {
      this.filteredLat = rawLat;
      this.filteredLng = rawLng;
      this.varianceM2 = acc * acc;
      this.hasLock = true;
    } else {
      const isMovingFast = speedKmH >= 2.2;
      const processSigmaPerSec = isMovingFast ? 3.6 : 0.85;
      const predictedVariance =
        this.varianceM2 + processSigmaPerSec * processSigmaPerSec * Math.min(dtPosSec, 12);

      const measVariance = Math.pow(Math.max(4, Math.min(45, acc)), 2);
      const gain = predictedVariance / (predictedVariance + measVariance);

      this.filteredLat = this.filteredLat + gain * (rawLat - this.filteredLat);
      this.filteredLng = this.filteredLng + gain * (rawLng - this.filteredLng);
      this.varianceM2 = (1 - gain) * predictedVariance;
    }

    this.lastPositionTs = timestampMs;
    this.lastAccuracyM = acc;

    // 5. Track point admission checks (strict <= 32m accuracy + noise-floor spacing)
    if (acc > 32) {
      return {
        acceptedForPosition: true,
        acceptedForTrack: false,
        latitude: this.filteredLat,
        longitude: this.filteredLng,
        speedKmH,
        deltaFromLastTrackKm: 0,
        rejectReason: 'track_accuracy_too_coarse',
      };
    }

    if (!lastTrackPoint) {
      return {
        acceptedForPosition: true,
        acceptedForTrack: true,
        latitude: this.filteredLat,
        longitude: this.filteredLng,
        speedKmH,
        deltaFromLastTrackKm: 0,
      };
    }

    const deltaKm = haversineDistanceKm(
      lastTrackPoint.latitude,
      lastTrackPoint.longitude,
      this.filteredLat,
      this.filteredLng
    );
    const deltaMeters = deltaKm * 1000;
    const dtTrackSec = Math.max(0.2, (timestampMs - lastTrackPoint.timestamp) / 1000);
    const trackSpeedKmH = (deltaKm / (dtTrackSec / 3600));

    // Estimate speed from filtered distance if hardware speed was absent/0
    if (speedKmH === 0 && deltaMeters > 3.5 && trackSpeedKmH > 1.2 && trackSpeedKmH < 65) {
      speedKmH = Math.round(trackSpeedKmH * 10) / 10;
    }
    if (speedKmH > 75) {
      speedKmH = 0;
    }

    // Require movement above accuracy noise floor (stops stationary GPS drift zigzags)
    const minStepMeters =
      speedKmH < 1.8 ? Math.max(6.5, acc * 0.48) : Math.max(3.5, acc * 0.25);

    if (deltaMeters < minStepMeters) {
      return {
        acceptedForPosition: true,
        acceptedForTrack: false,
        latitude: this.filteredLat,
        longitude: this.filteredLng,
        speedKmH,
        deltaFromLastTrackKm: 0,
        rejectReason: 'below_noise_floor',
      };
    }

    if (trackSpeedKmH > 72 && deltaMeters > 20) {
      return {
        acceptedForPosition: true,
        acceptedForTrack: false,
        latitude: this.filteredLat,
        longitude: this.filteredLng,
        speedKmH: 0,
        deltaFromLastTrackKm: 0,
        rejectReason: 'track_speed_spike',
      };
    }

    return {
      acceptedForPosition: true,
      acceptedForTrack: true,
      latitude: this.filteredLat,
      longitude: this.filteredLng,
      speedKmH,
      deltaFromLastTrackKm: deltaKm,
    };
  }
}

/**
 * When a GPS dropout gap (> 48m & > 6s) occurs (e.g. screen dimmed around a corner),
 * queries OSRM foot routing with a short timeout so the connecting line bends along
 * real streets instead of cutting diagonally across city blocks/buildings.
 * Fails silently and returns null if offline or if route deviates excessively.
 */
export async function fetchStreetBridgePoints(
  from: ActivityTrackPoint,
  to: ActivityTrackPoint
): Promise<ActivityTrackPoint[] | null> {
  const straightKm = haversineDistanceKm(
    from.latitude,
    from.longitude,
    to.latitude,
    to.longitude
  );
  const straightMeters = straightKm * 1000;
  if (straightMeters < 48 || straightMeters > 1500) {
    return null;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 2500);

  try {
    const url = `https://router.project-osrm.org/route/v1/foot/${from.longitude.toFixed(6)},${from.latitude.toFixed(6)};${to.longitude.toFixed(6)},${to.latitude.toFixed(6)}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const data = await res.json();
    const route = data?.routes?.[0];
    const coords: Array<[number, number]> | undefined = route?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 3) return null;

    // Avoid wild detours (only accept if street route <= 2.3x straight line)
    if (typeof route.distance === 'number' && route.distance > straightMeters * 2.3) {
      return null;
    }

    // Return only intermediate street-corner points between `from` and `to`
    const inner = coords.slice(1, -1);
    if (inner.length === 0) return null;

    const totalDt = Math.max(1, to.timestamp - from.timestamp);
    return inner.map(([lng, lat], idx) => {
      const frac = (idx + 1) / (inner.length + 1);
      return {
        latitude: lat,
        longitude: lng,
        timestamp: Math.round(from.timestamp + totalDt * frac),
        speed: to.speed ?? from.speed ?? 0,
      };
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}
