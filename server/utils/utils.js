const taskState = new Map();

export function getOrCreateState(sessionId) {
  if (!taskState.has(sessionId)) {
    taskState.set(sessionId, {
      currentTask: null,
      context: {},
      history: [],
      userCoordinates: null
    });
  }
  return taskState.get(sessionId);
}

export function getState(sessionId) {
  return taskState.get(sessionId) || null;
}

export function updateUserLocation(sessionId, userLocation) {
  const state = getOrCreateState(sessionId);
  if (userLocation && userLocation.lat && userLocation.lng) {
    state.userCoordinates = { lat: userLocation.lat, lng: userLocation.lng };
    if (userLocation.address) {
      state.context.location = userLocation.address;
    }
  }
}

export function calculateDistance(lat1, lon1, lat2, lon2) {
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

export function extractContext(userMessage, currentContext, model = null) {
  const lowerMessage = userMessage.toLowerCase();
  const context = { ...currentContext };

  if (lowerMessage.includes('medicine') || lowerMessage.includes('pharmacy') || 
      lowerMessage.includes('drug') || lowerMessage.includes('pill') || 
      lowerMessage.includes('paracetamol') || lowerMessage.includes('ibuprofen') || 
      lowerMessage.includes('aspirin') || 
      (lowerMessage.includes('find') && (lowerMessage.includes('near') || lowerMessage.includes('me')))) {
    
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

    if (lowerMessage.includes('urgent') || lowerMessage.includes('asap') || 
        lowerMessage.includes('emergency') || lowerMessage.includes('immediately')) {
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
    const budgetMatch = userMessage.match(/(?:budget|spend|have|allocation)[:\s]*\$?(\d+)/i) || 
                       userMessage.match(/budget:\s*(\d+)/i);
    if (budgetMatch) {
      context.budget = budgetMatch[1];
    }

    const dateMatch = userMessage.match(/(?:dates?|from|trip|travel)[:\s]*([a-z]+\s+\d+(?:\s*-\s*[a-z]+\s+\d+)?|\d+\s+days?)/i) || 
                     userMessage.match(/dates?:\s*([^,]+)/i);
    if (dateMatch) {
      context.dates = dateMatch[1];
    } else if (lowerMessage.includes('day') && !context.dates) {
      const dayMatch = userMessage.match(/(\d+)\s*day/i);
      if (dayMatch) {
        context.dates = `${dayMatch[1]} days`;
      }
    }

    const interestsMatch = userMessage.match(/(?:interest|like|enjoy|prefer|want)[:\s]*([^,]+(?:,\s*[^,]+)*)/i) || 
                          userMessage.match(/interests?:\s*([^,]+(?:,\s*[^,]+)*)/i);
    if (interestsMatch) {
      context.interests = interestsMatch[1].trim();
    }

    const travelersMatch = userMessage.match(/(?:people|travelers?|persons?|guests?)[:\s]*(\d+)/i) || 
                          userMessage.match(/(\d+)\s*(?:people|travelers?|persons?)/i);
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

