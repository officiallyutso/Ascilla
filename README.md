# Cursor Task Engine

A multi-agent system for completing real-world tasks using Google Gemini 2.5 Flash.

## Features

- **Medicine Finder**: Find nearby pharmacies and simulate calls to check stock
- **Bali Itinerary Planner**: Create personalized travel itineraries with iterative updates
- **Generative UI**: Dynamic component rendering based on task context
- **Task Registry**: Easily extensible architecture for adding new tasks

## Setup

### Backend

```bash
cd server
npm install
cp .env.example .env
###add your GEMINI_API_KEY to .env
npm run dev
```

### Frontend

```bash
cd client
npm install
npm run dev
```

## Usage

1. Start the backend server (port 5000)
2. Start the frontend dev server (port 3000)
3. Open http://localhost:3000
4. Try:
   - "Find me ibuprofen 200mg near downtown"
   - "Plan a 5-day Bali trip with $2000 budget"
   - "Change day 2" (after creating an itinerary)

## Architecture

- **Orchestrator**: Manages task flow and agent coordination
- **Planner Agent**: Breaks down user intent into steps
- **Retrieval Agent**: Simulates data fetching
- **Executor Agent**: Generates outcomes
- **UI Agent**: Determines which components to render
