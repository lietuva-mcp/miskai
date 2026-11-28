/** A point in WGS 84 degrees. */
export type Point = { latitude: number; longitude: number }

/** Lithuania with some kilometres to spare around it: a point outside is no place this layer maps. */
export const LITHUANIA = { latitude: { min: 53.8, max: 56.5 }, longitude: { min: 20.9, max: 26.9 } }

const EARTH_KM = 6371.0088

/** The great-circle distance between a and b in kilometres, to the metre. */
export function distanceKm(a: Point, b: Point): number {
  const rad = (degrees: number) => (degrees * Math.PI) / 180
  const dLat = rad(b.latitude - a.latitude)
  const dLon = rad(b.longitude - a.longitude)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2
  return Math.round(2 * EARTH_KM * Math.asin(Math.sqrt(h)) * 1000) / 1000
}
