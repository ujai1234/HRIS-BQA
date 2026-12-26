import { calculateHaversineDistance } from '../utils/geoUtils';

type Fence = { latitude: number; longitude: number; radiusMeters: number; strictMode: boolean };
type Fix = { latitude?: number; longitude?: number; accuracy?: number };

export function checkTeachingLocation(fix: Fix | null | undefined, fence: Fence) {
  const { latitude, longitude, accuracy } = fix ?? {};
  if (latitude == null || longitude == null || !Number.isFinite(latitude) || !Number.isFinite(longitude)
    || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    return { error: 'Koordinat tidak valid. Ambil ulang lokasi GPS.', distance: null };
  }
  const distance = calculateHaversineDistance(latitude, longitude, fence.latitude, fence.longitude);
  if (!Number.isFinite(distance) || !Number.isFinite(fence.radiusMeters) || fence.radiusMeters <= 0) {
    return { error: 'Pengaturan GPS tidak valid. Hubungi admin.', distance: null };
  }
  const limit = Math.min(60, fence.radiusMeters);
  if (accuracy == null || !Number.isFinite(accuracy) || accuracy <= 0 || (fence.strictMode && accuracy > limit)) {
    return { error: `Sinyal GPS belum akurat. Aktifkan lokasi presisi dan coba lagi di tempat terbuka (target ±${limit} m).`, distance };
  }
  const outside = distance > fence.radiusMeters;
  return { distance, error: outside && fence.strictMode ? 'Lokasi di luar radius presensi. Ambil ulang GPS.' : null };
}
