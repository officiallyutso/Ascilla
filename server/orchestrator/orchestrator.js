import { taskRegistry } from '../tasks/tasks.js';
import { extractContext, getOrCreateState, updateUserLocation } from '../utils/utils.js';

export function createOrchestrator(model) {
  async function process(userMessage, sessionId, userLocation = null) {
    const state = getOrCreateState(sessionId);
    
    if (userLocation) {
      updateUserLocation(sessionId, userLocation);
    }
    
    state.context = extractContext(userMessage, state.context, model);
    
    if (userMessage.toLowerCase().includes('search pharmacies in') || 
        userMessage.toLowerCase().includes('pharmacies in')) {
      const locationMatch = userMessage.match(/(?:search pharmacies in|pharmacies in)\s+(.+)/i);
      if (locationMatch) {
        const newLocation = locationMatch[1].trim();
        state.context.location = newLocation;
        state.userCoordinates = null;
        state.context.lastSearchedLocation = null;
        console.log(`[Orchestrator] Extracted new location from message: ${newLocation}`);
      }
    }
    
    if (userMessage.toLowerCase().includes('using my current location') || 
        userMessage.toLowerCase().includes('use my current location') ||
        userMessage.toLowerCase().includes('find medicine using my current location')) {
      if (userLocation && userLocation.lat && userLocation.lng) {
        updateUserLocation(sessionId, userLocation);
        console.log(`[Orchestrator] Using user's current location`);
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
          console.error('[Orchestrator] Gemini API quota exceeded. Using fallback.');
          return await processWithRuleBasedFallback(userMessage, state, model);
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

      if (parsed.contextUpdate) {
        Object.assign(state.context, parsed.contextUpdate);
      }

      if (parsed.task && taskRegistry[parsed.task]) {
        const taskHandler = taskRegistry[parsed.task];
        const tools = {};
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
      console.error('[Orchestrator] Error:', error.message);
      return {
        message: 'An error occurred while processing your request.',
        component: null,
        props: {},
        agentStatus: 'Error',
        nextSuggestedActions: []
      };
    }
  }

  async function processWithRuleBasedFallback(userMessage, state, model) {
    const lowerMessage = userMessage.toLowerCase();
    const context = state.context;
    
    if (lowerMessage.includes('medicine') || lowerMessage.includes('pharmacy') || 
        lowerMessage.includes('drug') || lowerMessage.includes('pill')) {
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
          {},
          model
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

  return {
    process
  };
}

