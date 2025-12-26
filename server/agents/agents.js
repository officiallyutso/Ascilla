export function planTask(taskType, context) {
  const plans = {
    medicine_finder: {
      requiredFields: ['medicine', 'dosage', 'location'],
      optionalFields: ['brand', 'quantity', 'urgency'],
      missingFields: []
    },
    bali_itinerary: {
      requiredFields: ['dates', 'budget', 'interests'],
      optionalFields: ['travelers'],
      missingFields: []
    }
  };

  const plan = plans[taskType];
  if (!plan) {
    return { missingFields: [], isValid: false };
  }

  plan.missingFields = plan.requiredFields.filter(field => !context[field]);

  return {
    ...plan,
    isValid: plan.missingFields.length === 0,
    hasAllRequired: plan.missingFields.length === 0
  };
}

import { searchPharmacies, generateCallTranscript } from '../tools/tools.js';

export async function retrievePharmacies(location, coordinates = null) {
  return await searchPharmacies(location, 5, coordinates);
}

export async function executeCallVerification(pharmacy, medicine, dosage, options = {}, model = null) {
  const {
    brand = null,
    quantity = null,
    urgency = 'normal'
  } = options;

  return await generateCallTranscript(
    pharmacy,
    medicine,
    dosage,
    brand,
    quantity,
    urgency,
    model
  );
}

export function determineUIComponent(taskType, context, data = {}) {
  const uiConfigs = {
    medicine_finder: {
      missingLocation: {
        component: 'LocationSelector',
        props: {
          currentLocation: context.userCoordinates ? 'Using your current location' : undefined,
          showUseCurrentLocation: !!context.userCoordinates
        }
      },
      missingFields: {
        component: 'ClarificationForm',
        props: {
          fields: data.missingFields || [],
          task: 'medicine_finder'
        }
      },
      hasResults: {
        component: 'MapView',
        props: {
          pharmacies: data.pharmacies || [],
          userLocation: context.location,
          medicine: context.medicine,
          dosage: context.dosage,
          callTerminal: data.callTerminal
        }
      },
      noResults: {
        component: 'LocationSelector',
        props: {
          currentLocation: context.location,
          showUseCurrentLocation: !!context.userCoordinates
        }
      }
    },
    bali_itinerary: {
      missingFields: {
        component: 'ClarificationForm',
        props: {
          fields: data.missingFields || [],
          task: 'bali_itinerary'
        }
      },
      hasItinerary: {
        component: 'ItineraryCard',
        props: {
          itinerary: data.itinerary,
          editable: true
        }
      }
    }
  };

  const config = uiConfigs[taskType];
  if (!config) {
    return { component: null, props: {} };
  }

  if (taskType === 'medicine_finder') {
    if (!context.location) {
      return config.missingLocation;
    }
    if (data.missingFields && data.missingFields.length > 0) {
      return config.missingFields;
    }
    if (data.pharmacies && data.pharmacies.length === 0) {
      return config.noResults;
    }
    if (data.pharmacies && data.pharmacies.length > 0) {
      return config.hasResults;
    }
  } else if (taskType === 'bali_itinerary') {
    if (data.missingFields && data.missingFields.length > 0) {
      return config.missingFields;
    }
    if (data.itinerary) {
      return config.hasItinerary;
    }
  }

  return { component: null, props: {} };
}

