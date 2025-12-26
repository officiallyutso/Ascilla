import { calculateDistance } from '../utils/utils.js';

export async function searchPharmacies(location, radius = 5, coordinates = null) {
  try {
    let lat, lng;

    if (coordinates && coordinates.lat && coordinates.lng) {
      lat = coordinates.lat;
      lng = coordinates.lng;
    } else {
      const geocodeResponse = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(location)}&limit=1`,
        {
          headers: {
            'User-Agent': 'CursorTaskEngine/1.0'
          }
        }
      );
      const geocodeData = await geocodeResponse.json();
      if (geocodeData.length === 0) {
        console.error(`[Tools] Geocoding failed for location: ${location}`);
        throw new Error('Location not found');
      }
      lat = parseFloat(geocodeData[0].lat);
      lng = parseFloat(geocodeData[0].lon);
      console.log(`[Tools] Geocoded ${location} to coordinates: ${lat}, ${lng}`);
    }

    console.log(`[Tools] Searching pharmacies near ${location} at coordinates ${lat}, ${lng}`);
    
    let searchRadius = radius * 1000;
    if (searchRadius > 5000) {
      searchRadius = 5000;
      console.log(`[Tools] Reduced search radius to 5km for dense area`);
    }
    
    const overpassQuery = `[out:json][timeout:15];(node["amenity"="pharmacy"](around:${searchRadius},${lat},${lng});node["shop"="pharmacy"](around:${searchRadius},${lat},${lng});way["amenity"="pharmacy"](around:${searchRadius},${lat},${lng}););out center;`;

    const endpoints = [
      'https://overpass.kumi.systems/api/interpreter',
      'https://overpass-api.de/api/interpreter'
    ];
    
    let overpassData = null;
    let lastError = null;
    
    for (const endpoint of endpoints) {
      try {
        console.log(`[Tools] Trying Overpass endpoint: ${endpoint}`);
        const overpassResponse = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: `data=${encodeURIComponent(overpassQuery)}`
        });

        const responseText = await overpassResponse.text();
        console.log(`[Tools] Response status: ${overpassResponse.status}, length: ${responseText.length}`);
        
        if (overpassResponse.status === 504 || overpassResponse.status === 429) {
          console.log(`[Tools] Endpoint ${endpoint} returned ${overpassResponse.status}, trying next...`);
          lastError = `HTTP ${overpassResponse.status}`;
          continue;
        }
        
        if (!responseText.trim().startsWith('{')) {
          console.log(`[Tools] Endpoint ${endpoint} returned non-JSON, trying next...`);
          lastError = 'Non-JSON response';
          continue;
        }
        
        try {
          overpassData = JSON.parse(responseText);
          if (overpassData.elements && overpassData.elements.length >= 0) {
            console.log(`[Tools] Successfully got ${overpassData.elements.length} elements from ${endpoint}`);
            break;
          }
        } catch (e) {
          console.error(`[Tools] Failed to parse response from ${endpoint}:`, e.message);
          lastError = e.message;
          continue;
        }
      } catch (error) {
        console.error(`[Tools] Request to ${endpoint} failed:`, error.message);
        lastError = error.message;
        continue;
      }
    }
    
    if (!overpassData) {
      console.error(`[Tools] All Overpass endpoints failed. Last error: ${lastError}`);
      return [];
    }
    
    console.log(`[Tools] Found ${overpassData.elements?.length || 0} pharmacy elements`);
    
    if (!overpassData || !overpassData.elements || overpassData.elements.length === 0) {
      console.log(`[Tools] No pharmacies found. OSM data may be limited in this area.`);
      return [];
    }

    const pharmacies = overpassData.elements
      .slice(0, 15)
      .map((element) => {
        const elat = element.lat || element.center?.lat;
        const elng = element.lon || element.center?.lon;
        
        if (!elat || !elng) return null;
        
        const distance = calculateDistance(lat, lng, elat, elng);
        
        let phone = 'Not available';
        let addressParts = [];
        if (element.tags?.['addr:street']) addressParts.push(element.tags['addr:street']);
        if (element.tags?.['addr:housenumber']) addressParts.push(element.tags['addr:housenumber']);
        if (element.tags?.['addr:city']) addressParts.push(element.tags['addr:city']);
        if (element.tags?.['addr:state']) addressParts.push(element.tags['addr:state']);
        
        let address = element.tags?.['addr:full'] || 
                     (addressParts.length > 0 ? addressParts.join(', ') : null) ||
                     element.tags?.['addr:city'] || 
                     location ||
                     'Address not available';

        if (element.tags?.['phone']) {
          phone = element.tags.phone;
        } else if (element.tags?.['contact:phone']) {
          phone = element.tags['contact:phone'];
        }

        const name = element.tags?.name || element.tags?.['name:en'] || 'Pharmacy';

        return {
          name,
          address: address || location,
          distance: `${distance.toFixed(1)} km`,
          phone,
          lat: elat,
          lng: elng,
          stock: true
        };
      })
      .filter(Boolean);

    return pharmacies.sort((a, b) => 
      parseFloat(a.distance) - parseFloat(b.distance)
    );
  } catch (error) {
    console.error('[Tools] Pharmacy search error:', error.message);
    console.error('[Tools] Error stack:', error.stack);
    return [];
  }
}

export async function searchBaliData(query) {
  const mockData = {
    attractions: ['Ubud Monkey Forest', 'Tanah Lot Temple', 'Tegallalang Rice Terraces'],
    hotels: ['The St. Regis Bali Resort', 'Four Seasons Resort Bali', 'COMO Shambhala Estate'],
    restaurants: ['Locavore', 'Merah Putih', 'Mozaic Restaurant Gastronomique']
  };
  return mockData;
}

export async function generateCallTranscript(pharmacy, medicine, dosage, brand = null, quantity = null, urgency = 'normal', model = null) {
  if (model) {
    try {
      const brandText = brand ? ` (preferred brand: ${brand})` : '';
      const quantityText = quantity ? `, quantity needed: ${quantity}` : '';
      const urgencyText = urgency === 'urgent' ? ' (urgent request)' : 
                         urgency === 'emergency' ? ' (emergency - needed immediately)' : '';
      
      const prompt = `Generate a realistic, natural phone call transcript between a customer and a pharmacist. 

Context:
- Pharmacy: ${pharmacy.name}
- Phone: ${pharmacy.phone || 'Not available'}
- Customer is calling to check availability of: ${medicine} ${dosage}${brandText}${quantityText}${urgencyText}

Generate a realistic conversation transcript that includes:
1. Customer greeting and request
2. Pharmacist checking stock
3. Natural back-and-forth conversation
4. Outcome (available or limited stock)
5. If available: confirmation and hold request
6. If limited: alternative suggestions

Make it sound natural and realistic. Include some variation - sometimes the medicine is available, sometimes it's limited stock. Be conversational and professional.

Format the transcript as:
[SIMULATED CALL TRANSCRIPT]

Calling: ${pharmacy.name}
Phone: ${pharmacy.phone || 'Not available'}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

You: "[customer's opening]"

Pharmacist: "[pharmacist's response]"

[Continue the conversation naturally...]

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Note: This is a simulated call transcript for demonstration purposes.

Respond with ONLY the transcript, no additional text.`;

      const result = await model.generateContent(prompt);
      const generatedTranscript = result.response.text();
      
      const hasStock = generatedTranscript.toLowerCase().includes('available') || 
                      generatedTranscript.toLowerCase().includes('yes') ||
                      generatedTranscript.toLowerCase().includes('have it') ||
                      generatedTranscript.toLowerCase().includes('in stock');
      const availability = hasStock ? 'available' : 'limited stock';
      
      return {
        pharmacy: pharmacy.name,
        phone: pharmacy.phone,
        transcript: generatedTranscript.trim(),
        confirmed: hasStock,
        availability: availability
      };
    } catch (error) {
      console.error('[Tools] Error generating call transcript with Gemini:', error.message);
    }
  }
  
  const brandText = brand ? ` (${brand} brand)` : '';
  const quantityText = quantity ? ` - ${quantity}` : '';
  const urgencyText = urgency === 'urgent' ? ' urgently' : 
                     urgency === 'emergency' ? ' immediately (emergency)' : '';
  
  const availability = Math.random() > 0.3 ? 'available' : 'limited stock';
  const hasStock = availability === 'available';
  
  let transcript = `[SIMULATED CALL TRANSCRIPT]\n\n`;
  transcript += `Calling: ${pharmacy.name}\n`;
  transcript += `Phone: ${pharmacy.phone || 'Not available'}\n`;
  transcript += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
  
  transcript += `You: "Hello, I'm calling to check if you have ${medicine}${brandText} ${dosage}${quantityText} in stock${urgencyText}?"\n\n`;
  
  if (hasStock) {
    transcript += `Pharmacist: "Yes, we have ${medicine} ${dosage}${brandText ? ` - ${brand} brand` : ''} in stock.`;
    if (quantity) {
      transcript += ` We can provide ${quantity}.`;
    }
    transcript += ` Would you like us to hold it for you?"\n\n`;
    
    transcript += `You: "Yes, please hold it. I'll be there in about 20 minutes."\n\n`;
    
    transcript += `Pharmacist: "Perfect! I'll have it ready at the counter.`;
    if (urgency === 'urgent' || urgency === 'emergency') {
      transcript += ` We'll prioritize your order.`;
    }
    transcript += ` See you soon!"\n\n`;
    
    transcript += `Confirmed: Medicine will be held for pickup`;
  } else {
    transcript += `Pharmacist: "I'm sorry, we currently have limited stock of ${medicine} ${dosage}.`;
    if (brand) {
      transcript += ` We don't have the ${brand} brand, but we have other brands available.`;
    }
    transcript += ` Would you like me to check our other branch or suggest an alternative?"\n\n`;
    
    transcript += `You: "Yes, please check if your other branch has it, or suggest an alternative."\n\n`;
    
    transcript += `Pharmacist: "Let me check... Our branch on Main Street has it in stock. Would you like me to transfer you or provide their number?"\n\n`;
    
    transcript += `You: "Please provide their number. Thank you!"\n\n`;
    
    transcript += `Pharmacist: "Sure! Their number is [Branch Phone]. Have a good day!"\n\n`;
    
    transcript += `Limited Stock: Alternative location suggested`;
  }
  
  transcript += `\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
  transcript += `Note: This is a simulated call transcript for demonstration purposes.`;
  
  return {
    pharmacy: pharmacy.name,
    phone: pharmacy.phone,
    transcript: transcript,
    confirmed: hasStock,
    availability: availability
  };
}

