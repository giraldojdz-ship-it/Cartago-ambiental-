import { Fragment, useEffect } from 'react';
import {
  Circle,
  MapContainer,
  Marker,
  Polyline,
  TileLayer,
  useMap,
} from 'react-leaflet';
import L from 'leaflet';
import { shortTruckName, type LatLng } from './map';

type TruckMarker = {
  truck_id: string;
  brand: string;
  lat: number;
  lng: number;
};

type AlternativeRoute = {
  id: string;
  path: LatLng[];
};

type MapViewProps = {
  house: LatLng | null;
  trucks: TruckMarker[];
  nearestTruck: TruckMarker | null;
  notifyRadiusM: number;
  routePath: LatLng[];
  alternativeRoutes: AlternativeRoute[];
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

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function truckIcon(brand: string) {
  const label = escapeHtml(shortTruckName(brand));

  return L.divIcon({
    className: 'map-marker truck-marker',
    html: `
      <div class="truck-icon">🚛</div>
      <div class="marker-label">${label}</div>
    `,
    iconSize: [92, 56],
    iconAnchor: [46, 28],
  });
}

const startIcon = L.divIcon({
  className: 'map-marker route-stop-marker',
  html: `
    <div class="route-stop start"></div>
    <div class="marker-label">Inicio</div>
  `,
  iconSize: [64, 42],
  iconAnchor: [32, 10],
});

const endIcon = L.divIcon({
  className: 'map-marker route-stop-marker',
  html: `
    <div class="marker-label">Fin</div>
    <div class="route-stop end"></div>
  `,
  iconSize: [56, 42],
  iconAnchor: [28, 32],
});

const routeLabelIcon = L.divIcon({
  className: 'map-marker route-label-marker',
  html: `<div class="route-line-label">Ruta actual</div>`,
  iconSize: [92, 24],
  iconAnchor: [46, 28],
});

const alternativeRouteLabelIcon = L.divIcon({
  className: 'map-marker route-label-marker',
  html: `<div class="route-line-label alternative">Ruta alternativa</div>`,
  iconSize: [124, 24],
  iconAnchor: [62, 28],
});

const alternativeStartIcon = L.divIcon({
  className: 'map-marker route-stop-marker',
  html: `
    <div class="route-stop start alternative"></div>
    <div class="marker-label">Inicio</div>
  `,
  iconSize: [64, 42],
  iconAnchor: [32, 10],
});

const alternativeEndIcon = L.divIcon({
  className: 'map-marker route-stop-marker',
  html: `
    <div class="marker-label">Fin</div>
    <div class="route-stop end alternative"></div>
  `,
  iconSize: [56, 42],
  iconAnchor: [28, 32],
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
  routePath = [],
  alternativeRoutes = [],
}: Omit<MapViewProps, 'nearestTruck'>) {
  const map = useMap();

  useEffect(() => {
    const points: [number, number][] = [];

    if (house) {
      points.push([house.lat, house.lng]);
      if (routePath.length < 2) {
        const bounds = radiusBounds(house.lat, house.lng, notifyRadiusM);
        points.push(bounds[0], bounds[1]);
      }
    }

    for (const truck of trucks) {
      points.push([truck.lat, truck.lng]);
    }

    for (const point of routePath) {
      points.push([point.lat, point.lng]);
    }

    for (const route of alternativeRoutes) {
      for (const point of route.path) {
        points.push([point.lat, point.lng]);
      }
    }

    if (points.length === 0) {
      return;
    }

    if (points.length === 1) {
      map.setView(points[0], 16);
    } else {
      map.fitBounds(points, {
        paddingTopLeft: [48, 48],
        paddingBottomRight: [48, 168],
        maxZoom: routePath.length > 1 || alternativeRoutes.length > 0 ? 14 : 16,
      });
    }

    map.invalidateSize();
  }, [house, trucks, notifyRadiusM, routePath, alternativeRoutes, map]);

  return null;
}

export default function MapView({
  house,
  trucks,
  nearestTruck,
  notifyRadiusM,
  routePath = [],
  alternativeRoutes = [],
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
  const routeStart = routePath[0] ?? null;
  const routeEnd = routePath.length > 1 ? routePath[routePath.length - 1] : null;
  const routeLabelPoint =
    routePath.length > 2
      ? routePath[Math.floor(routePath.length * 0.7)]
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
      <FitMap
        house={house}
        trucks={trucks}
        notifyRadiusM={notifyRadiusM}
        routePath={routePath}
        alternativeRoutes={alternativeRoutes}
      />
      {alternativeRoutes.map((route) =>
        route.path.length > 1 ? (
          <Polyline
            key={`alt-${route.id}`}
            positions={route.path.map((point) => [point.lat, point.lng])}
            pathOptions={{
              color: '#c47b17',
              weight: 4,
              opacity: 0.9,
              dashArray: '8 8',
            }}
          />
        ) : null
      )}
      {alternativeRoutes.map((route) => {
        const start = route.path[0] ?? null;
        const end =
          route.path.length > 1 ? route.path[route.path.length - 1] : null;
        const labelPoint =
          route.path.length > 2
            ? route.path[Math.floor(route.path.length * 0.35)]
            : null;

        return (
          <Fragment key={`alt-stops-${route.id}`}>
            {start ? (
              <Marker
                position={[start.lat, start.lng]}
                icon={alternativeStartIcon}
                zIndexOffset={680}
              />
            ) : null}
            {end ? (
              <Marker
                position={[end.lat, end.lng]}
                icon={alternativeEndIcon}
                zIndexOffset={680}
              />
            ) : null}
            {labelPoint ? (
              <Marker
                position={[labelPoint.lat, labelPoint.lng]}
                icon={alternativeRouteLabelIcon}
                zIndexOffset={620}
              />
            ) : null}
          </Fragment>
        );
      })}
      {routePath.length > 1 ? (
        <>
          <Polyline
            positions={routePath.map((point) => [point.lat, point.lng])}
            pathOptions={{
              color: '#ffffff',
              weight: 8,
              opacity: 0.9,
            }}
          />
          <Polyline
            positions={routePath.map((point) => [point.lat, point.lng])}
            pathOptions={{
              color: '#1f6b3a',
              weight: 5,
              opacity: 0.95,
            }}
          />
        </>
      ) : null}
      {routeStart ? (
        <Marker
          position={[routeStart.lat, routeStart.lng]}
          icon={startIcon}
          zIndexOffset={700}
        />
      ) : null}
      {routeEnd ? (
        <Marker
          position={[routeEnd.lat, routeEnd.lng]}
          icon={endIcon}
          zIndexOffset={700}
        />
      ) : null}
      {routeLabelPoint ? (
        <Marker
          position={[routeLabelPoint.lat, routeLabelPoint.lng]}
          icon={routeLabelIcon}
          zIndexOffset={650}
        />
      ) : null}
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
          icon={truckIcon(truck.brand)}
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
