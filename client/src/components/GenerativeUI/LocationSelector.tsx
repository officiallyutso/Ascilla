import React, { useState, useEffect } from 'react';
import { MapPin, Search, Loader2 } from 'lucide-react';

interface LocationSelectorProps {
  onSelect: (location: string) => void;
  currentLocation?: string;
  showUseCurrentLocation?: boolean;
}

export const LocationSelector = ({ onSelect, currentLocation, showUseCurrentLocation }: LocationSelectorProps) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (searchQuery.length < 3) {
      setSuggestions([]);
      return;
    }

    const searchLocations = async () => {
      setLoading(true);
      try {
        const response = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(searchQuery)}&limit=5`,
          {
            headers: {
              'User-Agent': 'CursorTaskEngine/1.0'
            }
          }
        );
        const data = await response.json();
        setSuggestions(data);
      } catch (error) {
        console.error('Location search error:', error);
        setSuggestions([]);
      } finally {
        setLoading(false);
      }
    };

    const timeoutId = setTimeout(searchLocations, 500);
    return () => clearTimeout(timeoutId);
  }, [searchQuery]);

  const handleSelect = (location: any) => {
    const locationName = location.display_name || location.name;
    onSelect(locationName);
    setSearchQuery('');
    setSuggestions([]);
  };

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-6">
      <div className="flex items-center gap-2 mb-4">
        <MapPin className="w-5 h-5 text-blue-600" />
        <h3 className="text-lg font-semibold">Select Location</h3>
      </div>

      {showUseCurrentLocation && currentLocation && (
        <div className="mb-4 p-3 bg-blue-50 border border-blue-200 rounded-md">
          <p className="text-sm text-gray-700 mb-2 font-medium">Your Current Location</p>
          <p className="text-sm text-gray-600 mb-3">{currentLocation}</p>
          <button
            onClick={() => onSelect(currentLocation)}
            className="w-full px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors text-sm font-medium"
          >
            Use Current Location
          </button>
        </div>
      )}

      <div className="mb-4 flex items-center gap-2">
        <div className="flex-1 border-t border-gray-300"></div>
        <span className="text-sm text-gray-500 px-2">OR</span>
        <div className="flex-1 border-t border-gray-300"></div>
      </div>

      <div className="relative">
        <div className="flex items-center gap-2 border border-gray-300 rounded-md px-3 py-2 focus-within:ring-2 focus-within:ring-blue-500">
          <Search className="w-4 h-4 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search for a city or location..."
            className="flex-1 outline-none text-sm"
          />
          {loading && <Loader2 className="w-4 h-4 animate-spin text-gray-400" />}
        </div>

        {suggestions.length > 0 && (
          <div className="absolute z-10 w-full mt-1 bg-white border border-gray-200 rounded-md shadow-lg max-h-60 overflow-y-auto">
            {suggestions.map((suggestion, idx) => (
              <button
                key={idx}
                onClick={() => handleSelect(suggestion)}
                className="w-full text-left px-4 py-3 hover:bg-gray-50 border-b border-gray-100 last:border-b-0 transition-colors"
              >
                <p className="font-medium text-sm text-gray-900">{suggestion.display_name}</p>
                {suggestion.type && (
                  <p className="text-xs text-gray-500 mt-1">{suggestion.type}</p>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      <p className="text-xs text-gray-500 mt-3">
        Type at least 3 characters to search for locations
      </p>
    </div>
  );
};

