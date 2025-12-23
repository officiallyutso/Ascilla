import { useState, useCallback } from 'react';

interface AgentResponse {
  message: string;
  component: string | null;
  props: Record<string, any>;
  agentStatus: string;
  nextSuggestedActions: string[];
}

export const useAgent = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendMessage = useCallback(async (
    message: string,
    sessionId: string = 'default',
    userLocation?: { lat: number; lng: number; address?: string }
  ): Promise<AgentResponse | null> => {
    setLoading(true);
    setError(null);

    try {
      // Use environment variable for API URL, fallback to relative path for dev
      const apiBaseUrl = import.meta.env.VITE_API_URL;
      let apiUrl = '/api/chat'; // Default for local dev
      
      if (apiBaseUrl) {
        // If full URL provided, append /api/chat
        if (apiBaseUrl.startsWith('http')) {
          apiUrl = `${apiBaseUrl}/api/chat`;
        } else {
          // If relative path provided, use as is
          apiUrl = apiBaseUrl;
        }
      }
      
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ message, sessionId, userLocation }),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data: AgentResponse = await response.json();
      return data;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to send message';
      setError(errorMessage);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  return { sendMessage, loading, error };
};
