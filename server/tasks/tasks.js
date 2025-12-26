import { planTask, retrievePharmacies, executeCallVerification, determineUIComponent } from '../agents/agents.js';

export async function medicineFinderTask(parsed, state, tools, model) {
  const context = state.context;
  let { medicine, location, dosage, brand, quantity, urgency } = context;

  const plan = planTask('medicine_finder', context);
  
  if (!plan.hasAllRequired) {
    const missingFields = plan.missingFields.map(fieldName => {
      const fieldConfigs = {
        medicine: { name: 'medicine', label: 'Medicine Name (e.g., Paracetamol, Ibuprofen)', type: 'text' },
        dosage: { name: 'dosage', label: 'Dosage (e.g., 200mg, 500mg)', type: 'text', placeholder: 'Enter dosage strength' },
        location: { name: 'location', label: 'Location', type: 'text' }
      };
      return fieldConfigs[fieldName];
    }).filter(Boolean);

    const optionalFields = plan.optionalFields
      .filter(field => !context[field])
      .map(fieldName => {
        const fieldConfigs = {
          brand: { name: 'brand', label: 'Brand Preference (optional, e.g., Crocin, Dolo)', type: 'text', optional: true },
          quantity: { name: 'quantity', label: 'Quantity (optional, e.g., 1 strip, 10 tablets)', type: 'text', optional: true },
          urgency: { name: 'urgency', label: 'Urgency (optional)', type: 'select', options: ['Normal', 'Urgent', 'Emergency'], optional: true }
        };
        return fieldConfigs[fieldName];
      }).filter(Boolean);

    const uiConfig = determineUIComponent('medicine_finder', context, { 
      missingFields: [...missingFields, ...optionalFields] 
    });

    return {
      ...uiConfig,
      agentStatus: 'Planning',
      message: parsed.message || 'I need a few details to help you find your medicine. Please provide the medicine name and dosage.'
    };
  }

  if (!location && state.userCoordinates && state.userCoordinates.lat && state.userCoordinates.lng) {
    if (state.context.location) {
      location = state.context.location;
      console.log(`[Task] Auto-using user's location: ${location}`);
    } else {
      try {
        const reverseGeocodeResponse = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=json&lat=${state.userCoordinates.lat}&lon=${state.userCoordinates.lng}`,
          {
            headers: {
              'User-Agent': 'CursorTaskEngine/1.0'
            }
          }
        );
        const reverseData = await reverseGeocodeResponse.json();
        location = reverseData.display_name || 'Your location';
        state.context.location = location;
        console.log(`[Task] Reverse geocoded user coordinates to: ${location}`);
      } catch (error) {
        location = 'Your location';
        state.context.location = location;
        console.log(`[Task] Using default location name for user coordinates`);
      }
    }
  }

  if (!location) {
    const uiConfig = determineUIComponent('medicine_finder', context);
    return {
      ...uiConfig,
      agentStatus: 'Planning',
      message: parsed.message || 'Please select a location or use your current location to search for pharmacies.'
    };
  }

  let searchCoordinates = null;
  const lastLocation = state.context.lastSearchedLocation;
  const isUsingUserLocation = location === state.context.location && 
                              state.userCoordinates && 
                              state.userCoordinates.lat && 
                              state.userCoordinates.lng;
  
  if (isUsingUserLocation || (lastLocation === location && state.userCoordinates && state.userCoordinates.lat && state.userCoordinates.lng)) {
    searchCoordinates = state.userCoordinates;
    console.log(`[Task] Using user's GPS coordinates for ${location}: ${searchCoordinates.lat}, ${searchCoordinates.lng}`);
  } else {
    console.log(`[Task] Geocoding location: ${location}`);
    try {
      const geocodeResponse = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(location)}&limit=1`,
        {
          headers: {
            'User-Agent': 'CursorTaskEngine/1.0'
          }
        }
      );
      const geocodeData = await geocodeResponse.json();
      if (geocodeData.length > 0) {
        searchCoordinates = {
          lat: parseFloat(geocodeData[0].lat),
          lng: parseFloat(geocodeData[0].lon)
        };
        if (!state.userCoordinates || location !== state.context.location) {
          state.userCoordinates = searchCoordinates;
          state.context.lastSearchedLocation = location;
        }
        console.log(`[Task] Geocoded ${location} to: ${searchCoordinates.lat}, ${searchCoordinates.lng}`);
      }
    } catch (error) {
      console.error(`[Task] Geocoding failed:`, error.message);
    }
  }
  
  console.log(`[Task] Searching for pharmacies: location=${location}`);
  const pharmacies = await retrievePharmacies(location, searchCoordinates);
  console.log(`[Task] Found ${pharmacies.length} pharmacies`);
  
  if (pharmacies.length === 0) {
    const uiConfig = determineUIComponent('medicine_finder', context);
    return {
      ...uiConfig,
      agentStatus: 'Checking Stores',
      message: `I couldn't find any pharmacies in OpenStreetMap data for ${location}. This might be because the area has limited mapping data. Try selecting a major city or use your GPS location.`,
      contextUpdate: { medicine, location, dosage }
    };
  }

  const selectedPharmacy = pharmacies[0];
  const callResult = await executeCallVerification(
    selectedPharmacy,
    medicine,
    dosage || 'standard',
    { brand, quantity, urgency },
    model
  );

  const uiConfig = determineUIComponent('medicine_finder', context, {
    pharmacies,
    callTerminal: {
      transcript: callResult.transcript,
      pharmacy: selectedPharmacy,
      medicine: medicine,
      dosage: dosage || 'standard',
      brand: brand || null,
      quantity: quantity || null,
      confirmed: callResult.confirmed,
      availability: callResult.availability
    }
  });

  return {
    ...uiConfig,
    agentStatus: 'Found Stores',
    message: `Found ${pharmacies.length} nearby pharmacies in ${location}. Showing results and checking availability of ${medicine}${dosage ? ` ${dosage}` : ''}${brand ? ` (${brand} brand)` : ''}.`,
    contextUpdate: { medicine, location, dosage, brand, quantity, urgency }
  };
}

export async function baliItineraryTask(parsed, state, tools, model) {
  const context = state.context;
  const { dates, budget, interests, itinerary, travelers } = context;

  const plan = planTask('bali_itinerary', context);
  
  if (!plan.hasAllRequired) {
    const missingFields = plan.missingFields.map(fieldName => {
      const fieldConfigs = {
        dates: { name: 'dates', label: 'Travel Dates (e.g., Jan 1-5 or 5 days)', type: 'text' },
        budget: { name: 'budget', label: 'Budget (USD)', type: 'number' },
        interests: { name: 'interests', label: 'Interests (e.g., rock climbing, seafood, trekking)', type: 'text' }
      };
      return fieldConfigs[fieldName];
    }).filter(Boolean);

    const uiConfig = determineUIComponent('bali_itinerary', context, { missingFields });

    return {
      ...uiConfig,
      agentStatus: 'Planning',
      message: 'I need a few essential details to create your Bali itinerary. Please provide your travel dates, budget, and interests.'
    };
  }

  if (!itinerary) {
    let dayCount = 5;
    let startDate = 'Jan 1';
    
    if (dates) {
      const dayMatch = dates.match(/(\d+)\s*days?/i);
      if (dayMatch) {
        dayCount = parseInt(dayMatch[1]);
      } else {
        const dateRangeMatch = dates.match(/([a-z]+)\s+(\d+)[-\s]+(\d+)/i);
        if (dateRangeMatch) {
          startDate = `${dateRangeMatch[1]} ${dateRangeMatch[2]}`;
          const endDay = parseInt(dateRangeMatch[3]);
          const startDay = parseInt(dateRangeMatch[2]);
          dayCount = endDay - startDay + 1;
        }
      }
    }

    const itineraryPrompt = `Create a detailed ${dayCount}-day Bali itinerary for a solo traveler based on:
- Budget: $${budget} USD
- Interests: ${interests}
- Dates: ${dates || `${startDate} onwards`}
- Traveler: Solo

Generate a personalized itinerary that matches ALL the interests mentioned. Make it realistic and detailed with specific place names.

Respond with JSON ONLY in this exact format (no other text):
{
  "days": [
    {
      "day": 1,
      "date": "${startDate}",
      "activities": [
        {"time": "09:00", "activity": "Specific activity name with location", "type": "meal"},
        {"time": "10:30", "activity": "Another specific activity", "type": "attraction"},
        {"time": "13:00", "activity": "Lunch at specific restaurant", "type": "meal"},
        {"time": "15:00", "activity": "Activity matching interests", "type": "activity"},
        {"time": "19:00", "activity": "Dinner at specific place", "type": "meal"}
      ]
    },
    {
      "day": 2,
      "date": "Jan 2",
      "activities": [...]
    }
  ]
}

Requirements:
- Include activities that match ALL interests: ${interests}
- Use specific place names (e.g., "Rock climbing at Uluwatu cliffs", "Seafood dinner at Jimbaran Bay", "Trekking at Campuhan Ridge")
- Include 4-6 activities per day
- Use realistic times
- Types must be: "meal", "attraction", "activity", or "transport"
- Generate ${dayCount} days total`;

    try {
      const itineraryResult = await model.generateContent(itineraryPrompt);
      const itineraryText = itineraryResult.response.text();
      console.log('[Task] Raw Gemini response length:', itineraryText.length);
      
      const jsonMatch = itineraryText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('No JSON found in Gemini response');
      }
      
      const generatedItinerary = JSON.parse(jsonMatch[0]);

      if (generatedItinerary.days && Array.isArray(generatedItinerary.days) && generatedItinerary.days.length > 0) {
        context.itinerary = {
          days: generatedItinerary.days.map((day, idx) => ({
            day: day.day || idx + 1,
            date: day.date || `${startDate.split(' ')[0]} ${parseInt(startDate.split(' ')[1] || '1') + idx}`,
            activities: (day.activities || []).map(act => ({
              time: act.time || '09:00',
              activity: act.activity || 'Activity',
              type: act.type || 'activity'
            }))
          })),
          budget: budget,
          interests: interests
        };
        console.log('[Task] Successfully generated itinerary with', context.itinerary.days.length, 'days');
      } else {
        throw new Error('Invalid itinerary format - missing or empty days array');
      }
    } catch (error) {
      console.error('[Task] Error generating itinerary:', error.message);
      return {
        component: null,
        props: {},
        agentStatus: 'Error',
        message: 'I encountered an error generating your itinerary. Please try again.'
      };
    }
  }

  const userMessage = parsed.message?.toLowerCase() || '';
  if (userMessage.includes('change day') || userMessage.includes('update day')) {
    const dayMatch = userMessage.match(/day\s*(\d+)/i);
    if (dayMatch) {
      const dayNum = parseInt(dayMatch[1]) - 1;
      if (context.itinerary && context.itinerary.days[dayNum]) {
        const updatePrompt = `Update Day ${dayNum + 1} of a Bali itinerary. User request: "${userMessage}". Current day activities: ${JSON.stringify(context.itinerary.days[dayNum].activities)}. 

Respond with JSON only:
{
  "activities": [
    {"time": "09:00", "activity": "Updated activity", "type": "meal|attraction|activity"}
  ]
}`;

        try {
          const updateResult = await model.generateContent(updatePrompt);
          const updateText = updateResult.response.text();
          const updateJsonMatch = updateText.match(/\{[\s\S]*\}/);
          const updated = JSON.parse(updateJsonMatch ? updateJsonMatch[0] : '{}');
          if (updated.activities) {
            context.itinerary.days[dayNum].activities = updated.activities;
          }
        } catch (error) {
          console.error('[Task] Error updating day:', error.message);
        }
      }
    }
  }

  if (!context.itinerary || !context.itinerary.days || context.itinerary.days.length === 0) {
    return {
      component: null,
      props: {},
      agentStatus: 'Building Schedule',
      message: 'Generating your personalized itinerary... This may take a moment.',
      contextUpdate: context
    };
  }

  const uiConfig = determineUIComponent('bali_itinerary', context, { itinerary: context.itinerary });

  return {
    ...uiConfig,
    agentStatus: 'Building Schedule',
    message: parsed.message || 'Here\'s your personalized Bali itinerary!',
    contextUpdate: context
  };
}

export const taskRegistry = {
  medicine_finder: medicineFinderTask,
  bali_itinerary: baliItineraryTask
};

