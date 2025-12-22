import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { taskRegistry } from './agents.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// CORS configuration
const corsOptions = {
  origin: process.env.FRONTEND_URL || '*',
  credentials: true,
  optionsSuccessStatus: 200
};
app.use(cors(corsOptions));
app.use(express.json());

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey || apiKey === 'your_api_key_here') {
  console.error('[Server] GEMINI_API_KEY not set or using placeholder. Please set a valid API key in .env file');
}

const genAI = new GoogleGenerativeAI(apiKey);
const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' }); ///subject to change

const taskState = new Map();

function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}

const tools = {
  searchPharmacies: async (location, radius = 5, coordinates = null) => {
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
          console.error(`[Server] Geocoding failed for location: ${location}`);
          throw new Error('Location not found');
        }
        lat = parseFloat(geocodeData[0].lat);
        lng = parseFloat(geocodeData[0].lon);
        console.log(`[Server] Geocoded ${location} to coordinates: ${lat}, ${lng}`);
      }

      console.log(`[Server] Searching pharmacies near ${location} at coordinates ${lat}, ${lng}`);
      
      let searchRadius = radius * 1000;
      if (searchRadius > 5000) {
        searchRadius = 5000;
        console.log(`[Server] Reduced search radius to 5km for dense area`);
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
          console.log(`[Server] Trying Overpass endpoint: ${endpoint}`);
          const overpassResponse = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: `data=${encodeURIComponent(overpassQuery)}`
          });


          // const elat = element.lat || element.center?.lat;
          // const elng = element.lon || element.center?.lon;
          
          // if (!elat || !elng) return null;
          
          // const distance = calculateDistance(lat, lng, elat, elng);
          
          // let phone = 'Not available';
          // let addressParts = [];
          // if (element.tags?.['addr:street']) addressParts.push(element.tags['addr:street']);
          // if (element.tags?.['addr:housenumber']) addressParts.push(element.tags['addr:housenumber']);
          // if (element.tags?.['addr:city']) addressParts.push(element.tags['addr:city']);
          // if (element.tags?.['addr:state']) addressParts.push(element.tags['addr:state']);
          
          const responseText = await overpassResponse.text();
          console.log(`[Server] Response status: ${overpassResponse.status}, length: ${responseText.length}`);
          
          if (overpassResponse.status === 504 || overpassResponse.status === 429) {
            console.log(`[Server] Endpoint ${endpoint} returned ${overpassResponse.status}, trying next...`);
            lastError = `HTTP ${overpassResponse.status}`;
            continue;
          }
          
          if (!responseText.trim().startsWith('{')) {
            console.log(`[Server] Endpoint ${endpoint} returned non-JSON, trying next...`);
            lastError = 'Non-JSON response';
            continue;
          }
          
          try {
            overpassData = JSON.parse(responseText);
            if (overpassData.elements && overpassData.elements.length >= 0) {
              console.log(`[Server] Successfully got ${overpassData.elements.length} elements from ${endpoint}`);
              break;
            }
          } catch (e) {
            console.error(`[Server] Failed to parse response from ${endpoint}:`, e.message);
            lastError = e.message;
            continue;
          }
        } catch (error) {
          console.error(`[Server] Request to ${endpoint} failed:`, error.message);
          lastError = error.message;
          continue;
        }
      }
      
      if (!overpassData) {
        console.error(`[Server] All Overpass endpoints failed. Last error: ${lastError}`);
        return [];
      }
      
      console.log(`[Server] Found ${overpassData.elements?.length || 0} pharmacy elements`);
      
      if (!overpassData || !overpassData.elements || overpassData.elements.length === 0) {
        console.log(`[Server] No pharmacies found. OSM data may be limited in this area.`);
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
      console.error('[Server] Pharmacy search error:', error.message);
      console.error('[Server] Error stack:', error.stack);
      return [];
    }
  },

  searchBaliData: async (query) => {
    const mockData = {
      attractions: ['Ubud Monkey Forest', 'Tanah Lot Temple', 'Tegallalang Rice Terraces'],
      hotels: ['The St. Regis Bali Resort', 'Four Seasons Resort Bali', 'COMO Shambhala Estate'],
      restaurants: ['Locavore', 'Merah Putih', 'Mozaic Restaurant Gastronomique']
    };
    return mockData;
  },

  generateCallTranscript: async (pharmacy, medicine, dosage, brand = null, quantity = null, urgency = 'normal', model = null) => {
    // Use Gemini to generate a realistic call transcript
    if (model) {
      try {
        const brandText = brand ? ` (preferred brand: ${brand})` : '';
        const quantityText = quantity ? `, quantity needed: ${quantity}` : '';
        const urgencyText = urgency === 'urgent' ? ' (urgent request)' : urgency === 'emergency' ? ' (emergency - needed immediately)' : '';
        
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

        console.error('[Server] Error generating call transcript with Gemini:', error.message);
      }
    }
    
    //////simple fallbackd
    const brandText = brand ? ` (${brand} brand)` : '';
    const quantityText = quantity ? ` - ${quantity}` : '';
    const urgencyText = urgency === 'urgent' ? ' urgently' : urgency === 'emergency' ? ' immediately (emergency)' : '';
    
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
      transcript += `Pharmacist: "I'm sorry, we currently have liited stock of ${medicine} ${dosage}.`;
      if (brand) {
        transcript += ` We don't have the ${brand} brand, but we have other brands available.`;
      }
      transcript += ` Would you like me to check our other brach or suggest an alternative?"\n\n`;
      
      transcript += `You: "Yesplease check if your other branch has it, or suggest an alternative."\n\n`;
      
      transcript += `Pharmacist: "Let me check... Our branch on Main Street has it in stock. Would you like me to transfer you or provide their number?"\n\n`;
      
      transcript += `You: "Please provide their numbr. Thank you!"\n\n`;
      
      transcript += `Pharmacist: "Sure! Their number is [Branch Phone]. Have a god day!"\n\n`;
      
      transcript += `Limited Stock: Alternative location suggested`;
    }
    
    transcript += `\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
    transcript += `Note: This is a simulated call transript for demonstration purposes.`;
    
    return {
      pharmacy: pharmacy.name,
      phone: pharmacy.phone,
      transcript: transcript,
      confirmed: hasStock,
      availability: availability
    };
  }
};

function extractContext(userMessage, currentContext, model = null) {
  const lowerMessage = userMessage.toLowerCase();
  const context = { ...currentContext };

  if (lowerMessage.includes('medicine') || lowerMessage.includes('pharmacy') || lowerMessage.includes('drug') || lowerMessage.includes('pill') || 
      lowerMessage.includes('paracetamol') || lowerMessage.includes('ibuprofen') || lowerMessage.includes('aspirin') ||
      lowerMessage.includes('find') && (lowerMessage.includes('near') || lowerMessage.includes('me'))) {
    
    
    const medicinePatterns = [
      /(?:find|search|need|looking for|want|get)\s+(?:me\s+)?([a-z]+(?:\s+[a-z]+)*?)(?:\s+\d+[mg]|\s+near|\s+me|\s+in|$)/i,
      /(?:find|search|need|looking for|want|get)\s+([a-z]+(?:\s+[a-z]+)*?)\s+(?:near|in|at)/i,
      /\b(paracetamol|ibuprofen|aspirin|dolo|crocin|calpol|disprin|combiflam|vicks|strepsils|betadine|bandaid|band-aid)\b/i
    ];
    
    for (const pattern of medicinePatterns) {
      const match = userMessage.match(pattern);
      if (match && match[1]) {
        const potentialMedicine = match[1].trim().toLowerCase();
        
        if (!['near', 'me', 'in', 'at', 'location', 'city'].includes(potentialMedicine)) {
          context.medicine = match[1].trim();
          break;
        }
      }
    }

    //////ddosage extraction
    const dosageMatch = userMessage.match(/(\d+\s*mg|mg\s*\d+)/i);
    if (dosageMatch) {
      context.dosage = dosageMatch[1].replace(/\s+/g, '').toLowerCase();
    }

    const brandMatch = userMessage.match(/(?:brand|prefer|want)\s+([a-z]+(?:\s+[a-z]+)*)/i);
    if (brandMatch) {
      context.brand = brandMatch[1].trim();
    }

    const quantityMatch = userMessage.match(/(\d+)\s*(?:strips?|tablets?|pills?|packets?|boxes?)/i);
    if (quantityMatch) {
      context.quantity = quantityMatch[1];
    }

    if (lowerMessage.includes('urgent') || lowerMessage.includes('asap') || lowerMessage.includes('emergency') || lowerMessage.includes('immediately')) {
      context.urgency = 'urgent';
    }

    const locationMatch = userMessage.match(/(?:near|in|at|search|find).*?(?:in|near|at)\s+([a-z\s,]+?)(?:\s+\d+[mg]|\s+for|$)/i);
    if (locationMatch) {
      context.location = locationMatch[1].trim();
    } else if (lowerMessage.includes('near me')) {
      context.location = 'near me';
    }
  }

  if (lowerMessage.includes('bali') || lowerMessage.includes('itinerary') || lowerMessage.includes('trip')) {
    const budgetMatch = userMessage.match(/(?:budget|spend|have|allocation)[:\s]*\$?(\d+)/i) || userMessage.match(/budget:\s*(\d+)/i);
    if (budgetMatch) {
      context.budget = budgetMatch[1];
    }

    const dateMatch = userMessage.match(/(?:dates?|from|trip|travel)[:\s]*([a-z]+\s+\d+(?:\s*-\s*[a-z]+\s+\d+)?|\d+\s+days?)/i) || userMessage.match(/dates?:\s*([^,]+)/i);
    if (dateMatch) {
      context.dates = dateMatch[1];
    } else if (lowerMessage.includes('day') && !context.dates) {
      const dayMatch = userMessage.match(/(\d+)\s*day/i);
      if (dayMatch) {
        context.dates = `${dayMatch[1]} days`;
      }
    }

    const interestsMatch = userMessage.match(/(?:interest|like|enjoy|prefer|want)[:\s]*([^,]+(?:,\s*[^,]+)*)/i) || userMessage.match(/interests?:\s*([^,]+(?:,\s*[^,]+)*)/i);
    if (interestsMatch) {
      context.interests = interestsMatch[1].trim();
    }

    const travelersMatch = userMessage.match(/(?:people|travelers?|persons?|guests?)[:\s]*(\d+)/i) || userMessage.match(/(\d+)\s*(?:people|travelers?|persons?)/i);
    if (travelersMatch) {
      context.travelers = travelersMatch[1];
    }
  }

  const keyValuePairs = userMessage.match(/(\w+):\s*([^,]+)/g);
  if (keyValuePairs) {
    keyValuePairs.forEach(pair => {
      const [key, value] = pair.split(':').map(s => s.trim());
      if (['medicine', 'location', 'dosage', 'dates', 'budget', 'interests'].includes(key.toLowerCase())) {
        context[key.toLowerCase()] = value;
      }
    });
  }

  return context;
}

async function processWithRuleBasedFallback(userMessage, state) {
  const lowerMessage = userMessage.toLowerCase();
  const context = state.context;
  
  if (lowerMessage.includes('medicine') || lowerMessage.includes('pharmacy') || lowerMessage.includes('drug') || lowerMessage.includes('pill')) {
    const medicineMatch = userMessage.match(/(?:find|search|need|looking for|want)\s+(?:me\s+)?([a-z]+(?:\s+[a-z]+)*?)(?:\s+\d+[mg]|\s+near|\s+in|$)/i);
    const dosageMatch = userMessage.match(/(\d+\s*mg)/i);
    const locationMatch = userMessage.match(/(?:near|in|at|search|find).*?(?:in|near|at)\s+([a-z\s,]+?)(?:\s+\d+[mg]|\s+for|$)/i);
    
    if (medicineMatch) context.medicine = medicineMatch[1].trim();
    if (dosageMatch) context.dosage = dosageMatch[1];
    if (locationMatch) context.location = locationMatch[1].trim();
    
    const keyValuePairs = userMessage.match(/(\w+):\s*([^,]+)/g);
    if (keyValuePairs) {
      keyValuePairs.forEach(pair => {
        const [key, value] = pair.split(':').map(s => s.trim());
        if (['medicine', 'location', 'dosage'].includes(key.toLowerCase())) {
          context[key.toLowerCase()] = value;
        }
      });
    }
    
    if (!context.medicine || !context.location || !context.dosage) {
      const missingFields = [];
      if (!context.medicine) missingFields.push({ name: 'medicine', label: 'Medicine Name', type: 'text' });
      if (!context.dosage) missingFields.push({ name: 'dosage', label: 'Dosage (e.g., 200mg)', type: 'text' });
      
      if (!context.location) {
        return {
          message: 'Please select a location to search for pharmacies.',
          component: 'LocationSelector',
          props: { currentLocation: state.userCoordinates ? 'Using your current location' : undefined },
          agentStatus: 'Planning',
          nextSuggestedActions: []
        };
      }
      
      if (missingFields.length > 0) {
        return {
          message: 'I need a bit more information to help you find your medicine.',
          component: 'ClarificationForm',
          props: { fields: missingFields, task: 'medicine_finder' },
          agentStatus: 'Planning',
          nextSuggestedActions: []
        };
      }
    }
    
    if (context.medicine && context.location && context.dosage) {
      const taskHandler = taskRegistry.medicine_finder;
      const taskResult = await taskHandler(
        { message: `Find ${context.medicine} ${context.dosage} in ${context.location}` },
        state,
        tools
      );
      return {
        message: taskResult.message,
        component: taskResult.component,
        props: taskResult.props || {},
        agentStatus: taskResult.agentStatus || 'Checking Stores',
        nextSuggestedActions: []
      };
    }
  }
  
  return {
    message: 'I\'m currently experiencing high API usage. Please try again in a few minutes, or be more specific with your request (e.g., "Find ibuprofen 200mg in Kolkata").',
    component: null,
    props: {},
    agentStatus: 'Error',
    nextSuggestedActions: []
  };
}

async function processWithOrchestrator(userMessage, sessionId, userLocation = null) {
  if (!taskState.has(sessionId)) {
    taskState.set(sessionId, {
      currentTask: null,
      context: {},
      history: []
    });
  }

  const state = taskState.get(sessionId);
  
  if (userLocation && userLocation.lat && userLocation.lng) {
    state.userCoordinates = { lat: userLocation.lat, lng: userLocation.lng };
    if (userLocation.address) {
      state.context.location = userLocation.address;
    }
  }
  
  state.context = extractContext(userMessage, state.context, model);
  
  if (userMessage.toLowerCase().includes('search pharmacies in') || userMessage.toLowerCase().includes('pharmacies in')) {
    const locationMatch = userMessage.match(/(?:search pharmacies in|pharmacies in)\s+(.+)/i);
    if (locationMatch) {
      const newLocation = locationMatch[1].trim();
      state.context.location = newLocation;
      state.userCoordinates = null;
      state.context.lastSearchedLocation = null;
      console.log(`[Server] Extracted new location from message: ${newLocation}, cleared old coordinates`);
    }
  }
  
  /////handling loc
  if (userMessage.toLowerCase().includes('using my current location') || 
      userMessage.toLowerCase().includes('use my current location') ||
      userMessage.toLowerCase().includes('find medicine using my current location')) {
    if (userLocation && userLocation.lat && userLocation.lng) {
      state.userCoordinates = { lat: userLocation.lat, lng: userLocation.lng };
      if (userLocation.address) {
        state.context.location = userLocation.address;
      }
      console.log(`[Server] Using user's current location: ${state.context.location || 'coordinates only'}`);
    }
  }
  
  state.history.push({ role: 'user', content: userMessage });

  const systemPrompt = `You are an orchestrator that manages task completion. Extract information and decide:
1. Which task the user wants (medicine_finder, bali_itinerary, or unknown)
2. What information is still missing
3. What component to render
4. What actions to suggest

Available tasks: ${Object.keys(taskRegistry).join(', ')}

Current extracted context: ${JSON.stringify(state.context)}

Respond ONLY with valid JSON:
{
  "task": "medicine_finder or bali_itinerary or null",
  "missingInfo": ["field1", "field2"],
  "component": "ComponentName or null",
  "props": {},
  "agentStatus": "Thinking|Planning|Calling|Checking Stores|Building Schedule",
  "nextActions": ["action1", "action2"],
  "message": "Brief response to user",
  "contextUpdate": {"field": "value"}
}`;

  try {
    const previousHistory = state.history
      .slice(0, -1)
      .slice(-6)
      .map(msg => ({
        role: msg.role === 'user' ? 'user' : 'model',
        parts: [{ text: msg.content }]
      }));

    let result;
    let response;
    
    try {
      if (previousHistory.length > 0 && previousHistory[0].role === 'user') {
        const chat = model.startChat({ history: previousHistory });
        const prompt = `${systemPrompt}\n\nUser message: ${userMessage}\n\nRespond with JSON only, no markdown.`;
        result = await chat.sendMessage(prompt);
      } else {
        const prompt = `${systemPrompt}\n\nUser message: ${userMessage}\n\nRespond with JSON only, no markdown.`;
        result = await model.generateContent(prompt);
      }
      response = result.response.text();
    } catch (error) {
      if (error.message.includes('429') || error.message.includes('quota') || error.message.includes('rate limit')) {
        console.error('[Server] Gemini API quota exceeded. Using rule-based fallback.');
        return await processWithRuleBasedFallback(userMessage, state);
      }
      throw error;
    }
    
    let parsed;
    try {
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      parsed = JSON.parse(jsonMatch ? jsonMatch[0] : response);
    } catch (e) {
      parsed = {
        task: null,
        message: response,
        component: null,
        props: {},
        agentStatus: 'Thinking',
        nextActions: []
      };
    }

    if (parsed.toolCalls && parsed.toolCalls.length > 0) {
      for (const toolCall of parsed.toolCalls) {
        const tool = tools[toolCall.name];
        if (tool) {
          const toolResult = await tool(...Object.values(toolCall.args || {}));
          parsed.toolResults = parsed.toolResults || {};
          parsed.toolResults[toolCall.name] = toolResult;
        }
      }
    }

    if (parsed.contextUpdate) {
      Object.assign(state.context, parsed.contextUpdate);
    }

    if (parsed.task && taskRegistry[parsed.task]) {
      const taskHandler = taskRegistry[parsed.task];
      const taskResult = await taskHandler(parsed, state, tools, model);
      Object.assign(parsed, taskResult);
      
      if (taskResult.contextUpdate) {
        Object.assign(state.context, taskResult.contextUpdate);
      }
    }

    state.history.push({ role: 'assistant', content: parsed.message });

    const apiResponse = {
      message: parsed.message,
      component: parsed.component,
      props: parsed.props || {},
      agentStatus: parsed.agentStatus || 'Thinking',
      nextSuggestedActions: parsed.nextActions || []
    };

    if (parsed.nextComponent) {
      apiResponse.nextComponent = parsed.nextComponent;
    }

    return apiResponse;
  } catch (error) {
    console.error('[Server] Error:', error.message);
    return {
      message: 'An error occurred while processing your request.',
      component: null,
      props: {},
      agentStatus: 'Error',
      nextSuggestedActions: []
    };
  }
}

app.post('/api/chat', async (req, res) => {
  try {
    const { message, sessionId = 'default', userLocation } = req.body;
    
    if (!message) {
      return res.status(400).json({ error: 'Message is required' });
    }

    console.log(`[Server] Received message: "${message}"`);
    if (userLocation) {
      console.log(`[Server] User location provided: ${JSON.stringify(userLocation)}`);
    }

    const result = await processWithOrchestrator(message, sessionId, userLocation);
    console.log(`[Server] Response: component=${result.component}, status=${result.agentStatus}`);
    res.json(result);
  } catch (error) {
    console.error('[Server] Chat error:', error.message);
    console.error('[Server] Error stack:', error.stack);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/test-pharmacy/:location', async (req, res) => {
  try {
    const { location } = req.params;
    console.log(`[Server] Test pharmacy search for: ${location}`);
    const pharmacies = await tools.searchPharmacies(location, 5);
    res.json({ location, count: pharmacies.length, pharmacies });
  } catch (error) {
    console.error('[Server] Test error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

app.use((err, req, res, next) => {
  console.error('[Server] Unhandled error:', err.message);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[Server] Listening on port ${PORT}`);
  console.log(`[Server] Environment: ${process.env.NODE_ENV || 'development'}`);
  if (process.env.FRONTEND_URL) {
    console.log(`[Server] Frontend URL: ${process.env.FRONTEND_URL}`);
  }
});
