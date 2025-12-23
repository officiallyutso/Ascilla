import { useState, useEffect } from 'react';

interface Location {
  lat: number;
  lng: number;
  address?: string;
}

export const useGeolocation = () => {
  const [location, setLocation] = useState<Location | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [permissionStatus, setPermissionStatus] = useState<'not-asked' | 'granted' | 'denied' | 'blocked'>('not-asked');

  const checkPermission = async () => {
    if (!navigator.geolocation) {
      setPermissionStatus('blocked');
      return 'blocked';
    }

    if ('permissions' in navigator) {
      try {
        const result = await navigator.permissions.query({ name: 'geolocation' });
        const status = result.state;
        setPermissionStatus(status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'not-asked');
        
        // Listen for permission changes
        result.onchange = () => {
          const newStatus = result.state;
          setPermissionStatus(newStatus === 'granted' ? 'granted' : newStatus === 'denied' ? 'denied' : 'not-asked');
        };
        
        if (status === 'granted') {
          return 'granted';
        } else if (status === 'denied') {
          return 'denied';
        }
      } catch (e) {
        console.log('Permission API not fully supported');
      }
    }

    const stored = localStorage.getItem('locationPermission');
    if (stored === 'granted') {
      setPermissionStatus('granted');
      return 'granted';
    } else if (stored === 'denied') {
      setPermissionStatus('denied');
      return 'denied';
    }

    setPermissionStatus('not-asked');
    return 'not-asked';
  };

  const getCurrentLocation = async (): Promise<Location | null> => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser');
      setPermissionStatus('blocked');
      return null;
    }

    setLoading(true);
    setError(null);

    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          const { latitude, longitude } = position.coords;
          
          try {
            const reverseGeocodeResponse = await fetch(
              `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`,
              {
                headers: {
                  'User-Agent': 'CursorTaskEngine/1.0'
                }
              }
            );
            const data = await reverseGeocodeResponse.json();
            const address = data.display_name || `${latitude}, ${longitude}`;

            const loc: Location = { lat: latitude, lng: longitude, address };
            setLocation(loc);
            setPermissionStatus('granted');
            localStorage.setItem('locationPermission', 'granted');
            setLoading(false);
            resolve(loc);
          } catch (err) {
            const loc: Location = { lat: latitude, lng: longitude };
            setLocation(loc);
            setPermissionStatus('granted');
            localStorage.setItem('locationPermission', 'granted');
            setLoading(false);
            resolve(loc);
          }
        },
        (err) => {
          setError(err.message);
          setPermissionStatus('denied');
          localStorage.setItem('locationPermission', 'denied');
          setLoading(false);
          resolve(null);
        },
        {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 0
        }
      );
    });
  };

  return { location, loading, error, getCurrentLocation, permissionStatus, checkPermission };
};

