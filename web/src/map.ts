export type LatLng = {
  lat: number;
  lng: number;
};

export function shortTruckName(brand: string) {
  const firstWord = brand.trim().split(/\s+/)[0];
  return firstWord || brand;
}

export function parseHousePosition(position: string | null): LatLng | null {
  if (!position) {
    return null;
  }

  const [latText, lngText] = position.split(',');
  const lat = Number(latText);
  const lng = Number(lngText);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }

  return { lat, lng };
}
