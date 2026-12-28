import {
  createHash,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto'

import type {
  EmergencyItemCategory,
  PartnerMedicalStore,
  PreviewHospitalLocation,
} from './emf-hopping-types'

export const PREVIEW_PICKUP_OTP_EXPIRY_MINUTES = 15
export const PREVIEW_PICKUP_OTP_MAX_ATTEMPTS = 5

const EARTH_RADIUS_KM = 6371

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180
}

/**
 * Calculates straight-line great-circle geographic distance in kilometers
 * using the Haversine formula.
 *
 * NOTE: This is an estimated straight-line geographic distance, NOT actual
 * road driving distance or travel time.
 */
export function calculateHaversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLat = toRadians(lat2 - lat1)
  const dLon = toRadians(lon2 - lon1)

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2)

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  const distanceKm = EARTH_RADIUS_KM * c

  return Math.round(distanceKm * 100) / 100
}

/**
 * Attaches computed Haversine distance from the hospital to each store
 * and returns a deterministically sorted list (nearest first, tie-broken by store.id).
 */
export function enrichAndSortPartnerStores(
  stores: Omit<PartnerMedicalStore, 'distance_km'>[],
  hospital: PreviewHospitalLocation
): PartnerMedicalStore[] {
  return stores
    .map((store) => ({
      ...store,
      distance_km: calculateHaversineDistanceKm(
        hospital.latitude,
        hospital.longitude,
        store.latitude,
        store.longitude
      ),
    }))
    .sort((a, b) => {
      if (a.distance_km !== b.distance_km) {
        return a.distance_km - b.distance_km
      }
      return a.id.localeCompare(b.id)
    })
}

/**
 * Selects the next nearest eligible partner store for automatic sequential hopping.
 *
 * Rules:
 * 1. Only active, currently open partner stores.
 * 2. Store must support the requested item category.
 * 3. Store must be within searchRadiusKm (straight-line Haversine).
 * 4. Store must NOT already have been attempted for this request.
 * 5. Strictly nearest-first (deterministic tie-breaker by store.id).
 *    NEVER skips a nearer eligible store merely because a farther store reports availability.
 */
export function selectNextNearestEligibleStore(params: {
  stores: PartnerMedicalStore[]
  itemCategory: EmergencyItemCategory
  searchRadiusKm: number
  attemptedStoreIds: ReadonlySet<string>
}): PartnerMedicalStore | null {
  const eligible = params.stores
    .filter((store) => {
      if (!store.is_active || !store.is_open_now) return false
      if (!store.supported_categories.includes(params.itemCategory)) return false
      if (store.distance_km > params.searchRadiusKm) return false
      if (params.attemptedStoreIds.has(store.id)) return false
      return true
    })
    .sort((a, b) => {
      if (a.distance_km !== b.distance_km) {
        return a.distance_km - b.distance_km
      }
      return a.id.localeCompare(b.id)
    })

  return eligible[0] ?? null
}

/**
 * Computes authoritative remaining response seconds from server clock.
 */
export function computeRemainingResponseSeconds(
  expiresAtIso: string | null,
  nowMs: number = Date.now()
): number | null {
  if (!expiresAtIso) return null
  const expiresMs = Date.parse(expiresAtIso)
  if (Number.isNaN(expiresMs)) return null
  return Math.max(0, Math.ceil((expiresMs - nowMs) / 1000))
}

/**
 * Generates an opaque, non-clinical collection reference containing no patient PII.
 */
export function buildCollectionReference(requestId: string): string {
  return `PKP-${requestId.slice(0, 8).toUpperCase()}`
}

/**
 * Generates a cryptographically random 6-digit pickup OTP and salted SHA-256
 * hash on the server. Development preview only — never expose the plaintext OTP
 * in medical store payloads or server logs.
 */
export function generateServerPickupOtp(): {
  otp: string
  salt: string
  hash: string
} {
  const otp = String(randomInt(100000, 1000000))
  const salt = randomBytes(16).toString('hex')
  const hash = hashPickupOtp(otp, salt)
  return { otp, salt, hash }
}

export function hashPickupOtp(otp: string, salt: string): string {
  return createHash('sha256').update(`${salt}:${otp}`).digest('hex')
}

export function verifyPickupOtpHash(
  submittedOtp: string,
  salt: string,
  expectedHash: string
): boolean {
  const candidateHash = hashPickupOtp(submittedOtp, salt)
  const a = Buffer.from(candidateHash, 'hex')
  const b = Buffer.from(expectedHash, 'hex')
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}
