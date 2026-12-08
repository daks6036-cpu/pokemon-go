import React, { useEffect, useRef } from 'react';
import { MapContainer, Marker, TileLayer } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { IoMdLocate } from 'react-icons/io';
import { useAppContext } from '../context/AppContext';
import { useSpawns } from '../Layouts/MainLayout';

const userIcon = L.icon({
  iconUrl: '/images/userLocation.png',
  iconSize: [25, 25],
  iconAnchor: [12.5, 15.5]
});

const spawnIcon = L.icon({
  iconUrl: '/images/spawnMarker.png',
  iconSize: [32, 50],
  iconAnchor: [16, 50]
});

const DEFAULT_CENTER: [number, number] = [29.3909, 76.9635];

/**
 * Interactive map showing the player position and the nearby spawns.
 * Uses Leaflet + OpenStreetMap tiles so no API key is required.
 */
const WebMap: React.FC = () => {
  const { geoLocationPosition } = useAppContext() as {
    geoLocationPosition: GeolocationPosition;
  };
  const spawns = useSpawns();
  const mapRef = useRef<L.Map | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);

  const center: [number, number] = [
    geoLocationPosition?.coords?.latitude ?? DEFAULT_CENTER[0],
    geoLocationPosition?.coords?.longitude ?? DEFAULT_CENTER[1]
  ];

  useEffect(() => {
    if (userMarkerRef.current && geoLocationPosition) {
      userMarkerRef.current.setLatLng(center);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geoLocationPosition]);

  const handleLocateClick = () => {
    if (mapRef.current && userMarkerRef.current) {
      mapRef.current.panTo(userMarkerRef.current.getLatLng());
    }
  };

  return (
    <div className='wrapper h-full w-full relative'>
      <MapContainer
        center={center}
        zoom={16}
        zoomControl={true}
        className='h-full w-full'
        ref={mapRef}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url='https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
        />
        {geoLocationPosition && (
          <Marker position={center} icon={userIcon} ref={userMarkerRef} />
        )}
        {spawns?.map((spawn) => (
          <Marker
            key={spawn.id}
            position={[spawn.latitude, spawn.longitude]}
            icon={spawnIcon}
          />
        ))}
      </MapContainer>
      <IoMdLocate
        className='absolute top-4 right-2 bg-white rounded-full p-2 h-10 w-10 cursor-pointer text-primary z-[1100]'
        onClick={handleLocateClick}
      />
    </div>
  );
};

export default WebMap;
