/** Apple Maps directions to a masjid's street address (null without one). */
export function directionsUrl(masjid: { address: string | null; city: string | null } | null | undefined): string | null {
  const street = masjid?.address?.trim();
  const city = masjid?.city?.trim();
  return street ? `https://maps.apple.com/directions?destination=${encodeURIComponent(city ? `${street}, ${city}` : street)}` : null;
}
