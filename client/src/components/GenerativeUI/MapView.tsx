import React from 'react';
import { MapPin } from 'lucide-react';
import { CallTerminal } from './CallTerminal';

interface Pharmacy {
  name: string;
  address: string;
  distance: string;
  phone: string;
}

interface CallTerminalData {
  transcript: string;
  pharmacy: {
    name: string;
    phone: string;
  };
  medicine: string;
  dosage: string;
  brand?: string | null;
  quantity?: string | null;
  confirmed?: boolean;
  availability?: string;
}

interface MapViewProps {
  pharmacies: Pharmacy[];
  userLocation?: string;
  medicine?: string;
  dosage?: string;
  callTerminal?: CallTerminalData;
}

export const MapView = ({ pharmacies, userLocation, medicine, dosage, callTerminal }: MapViewProps) => {
  return (
    <div className="space-y-6">
      <div className="bg-white rounded-lg border border-gray-200 p-6">
        <div className="flex items-center gap-2 mb-4">
          <MapPin className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold">Nearby Pharmacies</h3>
        </div>
        
        {userLocation && (
          <p className="text-sm text-gray-600 mb-4">Searching near: {userLocation}</p>
        )}

        {pharmacies.length === 0 && (
          <div className="text-center py-8 text-gray-500">
            <p className="mb-2">No pharmacies found in this area.</p>
            <p className="text-sm">Try selecting a different location or expanding your search radius.</p>
          </div>
        )}

        <div className="space-y-3">
          {pharmacies.map((pharmacy, idx) => (
            <div
              key={idx}
              className="border border-gray-200 rounded-lg p-4 hover:border-blue-300 transition-colors"
            >
              <div className="flex justify-between items-start mb-2">
                <h4 className="font-medium text-gray-900">{pharmacy.name}</h4>
                <span className="text-sm text-blue-600 font-medium">{pharmacy.distance}</span>
              </div>
              <p className="text-sm text-gray-600 mb-1">{pharmacy.address}</p>
              <p className="text-sm text-gray-500">{pharmacy.phone}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Show CallTerminal below MapView if call data is available */}
      {callTerminal && (
        <CallTerminal
          transcript={callTerminal.transcript}
          pharmacy={callTerminal.pharmacy}
          medicine={callTerminal.medicine}
          dosage={callTerminal.dosage}
          brand={callTerminal.brand}
          quantity={callTerminal.quantity}
          confirmed={callTerminal.confirmed}
          availability={callTerminal.availability}
        />
      )}
    </div>
  );
};
