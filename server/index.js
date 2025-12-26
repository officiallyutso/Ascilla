import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { createOrchestrator } from './orchestrator/orchestrator.js';
import { searchPharmacies } from './tools/tools.js';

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
const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });

///////orchestrator instance
const orchestrator = createOrchestrator(model);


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

    const result = await orchestrator.process(message, sessionId, userLocation);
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
    const pharmacies = await searchPharmacies(location, 5);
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
