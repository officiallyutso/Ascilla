import React from 'react';
import { Phone, CheckCircle } from 'lucide-react';

interface Pharmacy {
  name: string;
  address: string;
  distance: string;
  phone: string;
}

interface CallTerminalProps {
  transcript: string;
  pharmacy: {
    name: string;
    phone: string;
  };
  medicine: string;
  dosage: string;
  brand?: string | null;
  quantity?: string | null;
  pharmacies?: Pharmacy[];
  confirmed?: boolean;
  availability?: string;
}

export const CallTerminal = ({ transcript, pharmacy, medicine, dosage, brand, quantity, pharmacies, confirmed, availability }: CallTerminalProps) => {
  return (
    <div className="bg-gray-900 rounded-lg border border-gray-700 p-6 font-mono text-sm">
      <div className="flex items-center gap-2 mb-4">
        <Phone className="w-5 h-5 text-green-400" />
        <h3 className="text-lg font-semibold text-white">Simulated Call Transcript</h3>
      </div>

      <div className="bg-gray-800 rounded p-4 mb-4">
        <div className="text-gray-400 text-xs mb-2">Calling: {pharmacy.name}</div>
        <div className="text-gray-400 text-xs mb-2">Phone: {pharmacy.phone || 'Not available'}</div>
        <div className="text-gray-400 text-xs mb-4">
          Medicine: {medicine} {dosage}
          {brand && ` (${brand} brand)`}
          {quantity && ` - ${quantity}`}
        </div>
        <pre className="text-green-400 whitespace-pre-wrap text-xs leading-relaxed">{transcript}</pre>
      </div>

      <div className={`flex items-center gap-2 ${confirmed ? 'text-green-400' : 'text-yellow-400'}`}>
        <CheckCircle className="w-4 h-4" />
        <span className="text-sm">
          {confirmed ? 'Call completed - Medicine available' : `Call completed - ${availability || 'Limited stock'}`}
        </span>
      </div>
    </div>
  );
};
