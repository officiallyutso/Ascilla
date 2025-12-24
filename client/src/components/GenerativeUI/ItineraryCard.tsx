import { Calendar, DollarSign, Heart, Clock } from 'lucide-react';

interface Activity {
  time: string;
  activity: string;
  type: string;
}

interface Day {
  day: number;
  date: string;
  activities: Activity[];
}

interface Itinerary {
  days: Day[];
  budget: string;
  interests: string;
}

interface ItineraryCardProps {
  itinerary: Itinerary;
  editable?: boolean;
}

export const ItineraryCard = ({ itinerary, editable }: ItineraryCardProps) => {
  if (!itinerary || !itinerary.days || !Array.isArray(itinerary.days) || itinerary.days.length === 0) {
    return (
      <div className="bg-white rounded-lg border border-gray-200 p-6">
        <p className="text-gray-500">Generating your itinerary...</p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-6">
      <div className="mb-6">
        <h3 className="text-2xl font-bold mb-4">Your Bali Itinerary</h3>
        <div className="flex flex-wrap gap-4 text-sm">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-blue-600" />
            <span>{itinerary.days.length} days</span>
          </div>
          <div className="flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-green-600" />
            <span>Budget: ${itinerary.budget || 'N/A'}</span>
          </div>
          <div className="flex items-center gap-2">
            <Heart className="w-4 h-4 text-red-600" />
            <span>Interests: {itinerary.interests || 'N/A'}</span>
          </div>
        </div>
      </div>

      <div className="space-y-6">
        {itinerary.days.map((day) => (
          <div key={day.day} className="border border-gray-200 rounded-lg p-4">
            <div className="flex items-center gap-2 mb-4">
              <h4 className="text-lg font-semibold">Day {day.day}</h4>
              <span className="text-sm text-gray-500">{day.date || 'TBD'}</span>
            </div>
            <div className="space-y-2">
              {(day.activities || []).map((activity, idx) => (
                <div key={idx} className="flex items-start gap-3">
                  <div className="flex items-center gap-1 text-sm text-gray-600 min-w-[60px]">
                    <Clock className="w-3 h-3" />
                    <span>{activity.time}</span>
                  </div>
                  <div className="flex-1">
                    <span className="text-sm text-gray-900">{activity.activity}</span>
                    <span className="ml-2 text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded">
                      {activity.type}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {editable && (
        <p className="mt-4 text-sm text-gray-500 italic">
          You can say "Change day 2" to update specific days.
        </p>
      )}
    </div>
  );
};

