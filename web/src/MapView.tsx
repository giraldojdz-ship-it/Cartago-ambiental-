import { useEffect } from 'react';
import { Circle, MapContainer, Marker, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import type { LatLng } from './map';

type TruckMarker = {
  truck_id: string;
  brand: string;
  lat: number;
  lng: number;
};

type MapViewProps = {
  house: LatLng | null;
  trucks: TruckMarker[];
  nearestTruck: TruckMarker | null;
  notifyRadiusM: number;
};

const houseIcon = L.divIcon({
  className: 'map-marker house-marker',
  html: `
    <div class="house-pin"></div>
    <div class="marker-label">Tú (Mi Hogar)</div>
  `,
  iconSize: [92, 54],
  iconAnchor: [46, 28],
});

const truckIcon = L.divIcon({
  className: 'map-marker truck-marker',
  html: `
    <div class="truck-icon">🚛</div>
    <div class="marker-label">Camión de Aseo</div>
  `,
  iconSize: [120, 56],
  iconAnchor: [60, 28],
});

function ResizeMap() {
  const map = useMap();

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => map.invalidateSize());
    const onResize = () => map.invalidateSize();
    window.addEventListener('resize', onResize);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', onResize);
    };
  }, [map]);

  return null;
}

function radiusBounds(
  lat: number,
  lng: number,
  radiusM: number
): [[number, number], [number, number]] {
  const latDelta = radiusM / 111_320;
  const lngDelta = radiusM / (111_320 * Math.cos((lat * Math.PI) / 180));

  return [
    [lat - latDelta, lng - lngDelta],
    [lat + latDelta, lng + lngDelta],
  ];
}

function FitMap({
  house,
  trucks,
  notifyRadiusM,
}: Omit<MapViewProps, 'nearestTruck'>) {
  const map = useMap();

  useEffect(() => {
    const points: [number, number][] = [];

    if (house) {
      points.push([house.lat, house.lng]);
      const bounds = radiusBounds(house.lat, house.lng, notifyRadiusM);
      points.push(bounds[0], bounds[1]);
    }

    for (const truck of trucks) {
      points.push([truck.lat, truck.lng]);
    }

    if (points.length === 0) {
      return;
    }

    if (points.length === 1) {
      map.setView(points[0], 16);
    } else {
      map.fitBounds(points, {
        paddingTopLeft: [36, 36],
        paddingBottomRight: [36, 156],
        maxZoom: 16,
      });
    }

    map.invalidateSize();
  }, [house, trucks, notifyRadiusM, map]);

  return null;
}

export default function MapView({
  house,
  trucks,
  nearestTruck,
  notifyRadiusM,
}: MapViewProps) {
  const center: [number, number] = house
    ? [house.lat, house.lng]
    : [4.7464, -75.9117];
  const overlappingTruck = Boolean(
    house &&
      nearestTruck &&
      Math.abs(house.lat - nearestTruck.lat) < 0.00025 &&
      Math.abs(house.lng - nearestTruck.lng) < 0.00025
  );
  const houseMarker = house
    ? {
        lat: overlappingTruck ? house.lat + 0.00018 : house.lat,
        lng: overlappingTruck ? house.lng + 0.00018 : house.lng,
      }
    : null;

  return (
    <MapContainer
      center={center}
      zoom={16}
      className="map"
      zoomControl={false}
      attributionControl={false}
    >
      <TileLayer
        attribution='Tiles &copy; Esri'
        url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}"
      />
      <ResizeMap />
      <FitMap house={house} trucks={trucks} notifyRadiusM={notifyRadiusM} />
      {house ? (
        <Circle
          center={[house.lat, house.lng]}
          radius={notifyRadiusM}
          pathOptions={{
            color: '#2f8f4e',
            weight: 2,
            fillColor: '#8fd19e',
            fillOpacity: 0.16,
          }}
        />
      ) : null}
      {trucks.map((truck) => (
        <Marker
          key={truck.truck_id}
          position={[truck.lat, truck.lng]}
          icon={truckIcon}
          zIndexOffset={400}
        />
      ))}
      {houseMarker ? (
        <Marker
          position={[houseMarker.lat, houseMarker.lng]}
          icon={houseIcon}
          zIndexOffset={800}
        />
      ) : null}
    </MapContainer>
  );
}
