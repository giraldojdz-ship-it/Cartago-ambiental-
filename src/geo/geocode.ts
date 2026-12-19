export type GeocodedPlace = {
  display_name: string;
  lat: number;
  lng: number;
  geojson: Record<string, unknown> | null;
};

type NominatimHit = {
  display_name?: string;
  lat?: string;
  lon?: string;
  geojson?: Record<string, unknown>;
};

const CARTAGO_VIEWBOX = '-75.96,4.79,-75.87,4.72';

function normalizeText(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9# ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function resultMatchesQuery(displayName: string, query: string) {
  const haystackTokens = new Set(normalizeText(displayName).split(' '));
  const tokens = normalizeText(query)
    .split(' ')
    .filter(
      (token) =>
        token !== 'cartago' &&
        token !== 'colombia' &&
        (token.length >= 2 || /^\d+[a-z]?$/.test(token))
    );

  if (tokens.length === 0) {
    return haystackTokens.has('cartago');
  }

  return tokens.every((token) => haystackTokens.has(token));
}

export async function geocodeAskedPlace(query: string) {
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', `${query}, Cartago, Valle del Cauca, Colombia`);
  url.searchParams.set('format', 'json');
  url.searchParams.set('limit', '5');
  url.searchParams.set('countrycodes', 'co');
  url.searchParams.set('polygon_geojson', '1');
  url.searchParams.set('viewbox', CARTAGO_VIEWBOX);
  url.searchParams.set('bounded', '1');

  const response = await fetch(url, {
    headers: {
      'User-Agent': 'CartagoAmbiental/1.0 (chat geocode)',
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`No se pudo geocodificar la dirección (${response.status})`);
  }

  const hits = (await response.json()) as NominatimHit[];

  return hits
    .map((hit) => {
      const lat = Number(hit.lat);
      const lng = Number(hit.lon);

      if (!hit.display_name || !Number.isFinite(lat) || !Number.isFinite(lng)) {
        return null;
      }

      const geojson =
        hit.geojson &&
        typeof hit.geojson.type === 'string' &&
        'coordinates' in hit.geojson
          ? {
              type: hit.geojson.type,
              coordinates: hit.geojson.coordinates,
            }
          : null;

      return {
        display_name: hit.display_name,
        lat,
        lng,
        geojson,
      };
    })
    .filter((hit): hit is GeocodedPlace => hit !== null)
    .filter((hit) => resultMatchesQuery(hit.display_name, query));
}
