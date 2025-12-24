import { useState, useRef, useEffect } from 'react';
import { Send, Loader2, MapPin, Paperclip, X } from 'lucide-react';
import { useAgent } from './hooks/useAgent';
import { useGeolocation } from './hooks/useGeolocation';
import { MapView } from './components/GenerativeUI/MapView';
import { CallTerminal } from './components/GenerativeUI/CallTerminal';
import { ClarificationForm } from './components/GenerativeUI/ClarificationForm';
import { ItineraryCard } from './components/GenerativeUI/ItineraryCard';
import { LocationSelector } from './components/GenerativeUI/LocationSelector';
import { Sidebar } from './components/Sidebar';

const componentMap = {
  MapView,
  CallTerminal,
  ClarificationForm,
  ItineraryCard,
  LocationSelector
};

function App() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [currentComponent, setCurrentComponent] = useState(null);
  const [componentProps, setComponentProps] = useState({});
  const [agentStatus, setAgentStatus] = useState('');
  const [nextActions, setNextActions] = useState([]);
  const messagesEndRef = useRef(null);
  const { sendMessage, loading } = useAgent();
  const { location, getCurrentLocation, loading: locationLoading, permissionStatus, checkPermission } = useGeolocation();
  const [hasCheckedPermission, setHasCheckedPermission] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [currentChatId, setCurrentChatId] = useState(null);
  const [selectedImage, setSelectedImage] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [extractedText, setExtractedText] = useState(null);
  const [extractingText, setExtractingText] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    const initLocation = async () => {
      const status = await checkPermission();
      setHasCheckedPermission(true);
      
      // If permission is already granted, get location automatically
      if (status === 'granted') {
        await getCurrentLocation();
      }
      // If not asked, we'll show the prompt (don't auto-request to avoid annoying users)
    };
    initLocation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, currentComponent]);

  // Save chat history to localStorage whenever messages change
  useEffect(() => {
    if (messages.length > 0) {
      const chatId = currentChatId || `chat-${Date.now()}`;
      setCurrentChatId(chatId);

      const chatHistory = {
        id: chatId,
        title: messages.find(m => m.role === 'user')?.content?.substring(0, 50) || 'New Chat',
        messages: messages,
        timestamp: Date.now()
      };

      // Load existing history
      const existingHistory = localStorage.getItem('chatHistory');
      let history = [];
      if (existingHistory) {
        try {
          history = JSON.parse(existingHistory);
        } catch (e) {
          console.error('Error parsing chat history:', e);
        }
      }

      // Update or add current chat
      const existingIndex = history.findIndex(h => h.id === chatId);
      if (existingIndex >= 0) {
        history[existingIndex] = chatHistory;
      } else {
        history.unshift(chatHistory);
      }

      // Keep only last 50 chats
      history = history.slice(0, 50);

      localStorage.setItem('chatHistory', JSON.stringify(history));
    }
  }, [messages, currentChatId]);

  const handleNewChat = () => {
    setMessages([]);
    setCurrentComponent(null);
    setComponentProps({});
    setAgentStatus('');
    setNextActions([]);
    setCurrentChatId(null);
    setInput('');
    setSelectedImage(null);
    setImagePreview(null);
  };

  const handleImageSelect = async (e) => {
    const file = e.target.files[0];
    if (file && file.type.startsWith('image/')) {
      setSelectedImage(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setImagePreview(reader.result);
      };
      reader.readAsDataURL(file);

      // Extract text from image using OCR
      setExtractingText(true);
      try {
        const Tesseract = (await import('tesseract.js')).default;
        const { data: { text } } = await Tesseract.recognize(file, 'eng', {
          logger: m => {
            // Optional: log progress if needed
            if (m.status === 'recognizing text') {
              // Progress updates can be logged here
            }
          }
        });
        const cleanedText = text.trim();
        setExtractedText(cleanedText);
        console.log('[OCR] Extracted text:', cleanedText);
      } catch (error) {
        console.error('[OCR] Error extracting text:', error);
        setExtractedText(null);
      } finally {
        setExtractingText(false);
      }
    }
  };

  const handleRemoveImage = () => {
    setSelectedImage(null);
    setImagePreview(null);
    setExtractedText(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSelectChat = (chatId) => {
    const existingHistory = localStorage.getItem('chatHistory');
    if (existingHistory) {
      try {
        const history = JSON.parse(existingHistory);
        const chat = history.find((h) => h.id === chatId);
        if (chat) {
          setMessages(chat.messages || []);
          setCurrentChatId(chatId);
          setInput('');
          // Try to restore component state from last message if possible
          // This is a simplified version - you might want to store component state in history
          setCurrentComponent(null);
          setComponentProps({});
        }
      } catch (e) {
        console.error('Error loading chat:', e);
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if ((!input.trim() && !selectedImage) || loading) return;

    const userMessage = input.trim();
    
    // Combine user message with extracted text from image (if available)
    // The extracted text is sent to AI but not shown to user
    let fullMessage = userMessage;
    if (extractedText) {
      fullMessage = userMessage 
        ? `${userMessage}\n\n[Image content: ${extractedText}]`
        : `[Image content: ${extractedText}]`;
    }
    
    setInput('');
    
    // Add message with image if available (but don't show extracted text to user)
    const messageContent = selectedImage 
      ? { role: 'user', content: userMessage || 'Sent an image', image: imagePreview }
      : { role: 'user', content: userMessage };
    
    setMessages(prev => [...prev, messageContent]);
    
    // Clear image after sending
    setSelectedImage(null);
    setImagePreview(null);
    setExtractedText(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }

    const needsLocation = (fullMessage.toLowerCase().includes('near') || 
                          fullMessage.toLowerCase().includes('pharmacy') ||
                          fullMessage.toLowerCase().includes('medicine') ||
                          (fullMessage.toLowerCase().includes('find') && fullMessage.toLowerCase().includes('medicine'))) &&
                          !fullMessage.toLowerCase().includes('in ') && 
                          !fullMessage.toLowerCase().includes('search pharmacies in');
    
    let userLoc = location;
    if (needsLocation && !location && permissionStatus !== 'denied' && permissionStatus !== 'blocked') {
      setMessages(prev => [...prev, { 
        role: 'assistant', 
        content: 'Getting your location to find nearby pharmacies...' 
      }]);
      userLoc = await getCurrentLocation();
      if (!userLoc && permissionStatus !== 'denied' && permissionStatus !== 'blocked') {
        setMessages(prev => [...prev, { 
          role: 'assistant', 
          content: 'Could not get your location. You can select a location manually or specify it in your message.' 
        }]);
      }
    }

    // Send the full message (including extracted text from image) to the backend
    const response = await sendMessage(fullMessage, 'default', userLoc || undefined);
    if (response) {
      setMessages(prev => [...prev, { role: 'assistant', content: response.message }]);
      setAgentStatus(response.agentStatus);
      setNextActions(response.nextSuggestedActions);
      
      if (response.component && componentMap[response.component]) {
        setCurrentComponent(response.component);
        setComponentProps(response.props);
      } else {
        setCurrentComponent(null);
      }
    }
  };

  const handleClarificationSubmit = async (data) => {
    const clarificationMessage = Object.entries(data)
      .map(([key, value]) => `${key}: ${value}`)
      .join(', ');
    
    setCurrentComponent(null);
    setInput('');
    
    setMessages(prev => [...prev, { role: 'user', content: clarificationMessage }]);

    const needsLocation = clarificationMessage.toLowerCase().includes('location');
    let userLoc = location;
    if (needsLocation && !location) {
      userLoc = await getCurrentLocation();
    }

    const response = await sendMessage(clarificationMessage, 'default', userLoc || undefined);
    if (response) {
      setMessages(prev => [...prev, { role: 'assistant', content: response.message }]);
      setAgentStatus(response.agentStatus);
      setNextActions(response.nextSuggestedActions);
      
      if (response.component && componentMap[response.component]) {
        setCurrentComponent(response.component);
        setComponentProps(response.props);
      } else {
        setCurrentComponent(null);
      }
    }
  };

  const handleActionClick = (action) => {
    setInput(action);
    setTimeout(() => {
      handleSubmit(new Event('submit'));
    }, 100);
  };

  const handleLocationSelect = async (locationName) => {
    setCurrentComponent(null);
    
    if (locationName === location?.address) {
      const message = `Find medicine using my current location`;
      setMessages(prev => [...prev, { role: 'user', content: message }]);
      const response = await sendMessage(message, 'default', location);
      if (response) {
        setMessages(prev => [...prev, { role: 'assistant', content: response.message }]);
        setAgentStatus(response.agentStatus);
        setNextActions(response.nextSuggestedActions);
        
        if (response.component && componentMap[response.component]) {
          setCurrentComponent(response.component);
          setComponentProps(response.props);
        } else {
          setCurrentComponent(null);
        }
      }
    } else {
      const message = `Search pharmacies in ${locationName}`;
      setMessages(prev => [...prev, { role: 'user', content: message }]);
      const response = await sendMessage(message, 'default', undefined);
      if (response) {
        setMessages(prev => [...prev, { role: 'assistant', content: response.message }]);
        setAgentStatus(response.agentStatus);
        setNextActions(response.nextSuggestedActions);
        
        if (response.component && componentMap[response.component]) {
          setCurrentComponent(response.component);
          setComponentProps(response.props);
        } else {
          setCurrentComponent(null);
        }
      }
    }
  };

  const renderComponent = () => {
    if (!currentComponent || !componentMap[currentComponent]) return null;
    
    const Component = componentMap[currentComponent];
    let props = componentProps;
    
    if (currentComponent === 'ClarificationForm') {
      props = { ...componentProps, onSubmit: handleClarificationSubmit };
    } else if (currentComponent === 'LocationSelector') {
      props = { 
        ...componentProps, 
        onSelect: handleLocationSelect, 
        currentLocation: location?.address,
        showUseCurrentLocation: !!location
      };
    } else if (currentComponent === 'ItineraryCard') {
      if (!componentProps.itinerary || !componentProps.itinerary.days) {
        return (
          <div className="bg-white rounded-lg border border-gray-200 p-6">
            <p className="text-gray-500">Generating your itinerary...</p>
          </div>
        );
      }
    }
    
    try {
      return <Component {...props} />;
    } catch (error) {
      console.error('Error rendering component:', error);
      return (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <p className="text-red-600">Error rendering component. Please try again.</p>
        </div>
      );
    }
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <Sidebar
        isOpen={sidebarOpen}
        onToggle={() => setSidebarOpen(!sidebarOpen)}
        onNewChat={handleNewChat}
        onSelectChat={handleSelectChat}
        currentChatId={currentChatId}
      />
      {/* Spacer for sidebar */}
      <div className={`transition-all duration-300 ease-in-out ${sidebarOpen ? 'ml-64' : 'ml-16'}`}>
        <div className="flex flex-col min-h-screen">
        <header className="bg-white border-b border-gray-200 px-6 py-4">
          <h1 className="text-2xl font-bold text-gray-900 pl-4">Ascilla</h1>
          {agentStatus && (
            <p className="text-sm text-gray-600 mt-1 pl-4">{agentStatus}</p>
          )}
        </header>

        <div className="flex-1 overflow-y-auto px-6 py-6 pb-24">
          <div className="max-w-4xl mx-auto space-y-6">
          {hasCheckedPermission && !location && permissionStatus === 'not-asked' && messages.length === 0 && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-6 max-w-md mx-auto">
              <div className="flex items-center gap-2 text-blue-700 mb-3">
                <MapPin className="w-6 h-6" />
                <p className="text-base font-semibold">Enable Location Access</p>
              </div>
              <p className="text-sm text-blue-600 mb-4">
                For accurate pharmacy searches, we'll need your location. This helps us find nearby pharmacies automatically.
              </p>
              <button
                onClick={getCurrentLocation}
                disabled={locationLoading}
                className="w-full px-4 py-3 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50 text-sm font-medium transition-colors"
              >
                {locationLoading ? 'Getting location...' : 'Enable Location'}
              </button>
              <p className="text-xs text-blue-500 mt-3 text-center">
                You can also search by city name if you prefer
              </p>
            </div>
          )}
          {hasCheckedPermission && (permissionStatus === 'denied' || permissionStatus === 'blocked') && messages.length === 0 && (
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 max-w-md mx-auto">
              <div className="flex items-center gap-2 text-yellow-700 mb-2">
                <MapPin className="w-5 h-5" />
                <p className="text-sm font-medium">Location Blocked</p>
              </div>
              <p className="text-sm text-yellow-600">
                Location access is blocked. You can still search by typing a location name (e.g., "Find medicine in Kolkata").
              </p>
            </div>
          )}
          {messages.length === 0 && (
            <div className="text-center py-12">
              <h2 className="text-xl font-semibold text-gray-700 mb-2">
                How can I help you today?
              </h2>
              <p className="text-gray-500 mb-4">
                Try: "Find me ibuprofen 200mg" or "Plan a 5-day Bali trip"
              </p>
            </div>
          )}

          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[80%] rounded-lg px-4 py-2 ${
                  msg.role === 'user'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white border border-gray-200 text-gray-900'
                }`}
              >
                {msg.image && (
                  <img
                    src={msg.image}
                    alt="Uploaded"
                    className="max-w-full max-h-64 rounded-lg mb-2 object-cover"
                  />
                )}
                {msg.content && <p className="whitespace-pre-wrap">{msg.content}</p>}
              </div>
            </div>
          ))}

          {renderComponent()}

          {loading && (
            <div className="flex items-center gap-2 text-gray-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Processing...</span>
            </div>
          )}

          {nextActions.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {nextActions.map((action, idx) => (
                <button
                  key={idx}
                  onClick={() => handleActionClick(action)}
                  className="px-4 py-2 bg-gray-100 hover:bg-gray-200 rounded-md text-sm text-gray-700 transition-colors"
                >
                  {action}
                </button>
              ))}
            </div>
          )}

            <div ref={messagesEndRef} />
          </div>
        </div>

        <footer className={`fixed bottom-0 bg-white border-t border-gray-200 px-6 py-4 z-40 transition-all duration-300 ease-in-out ${
          sidebarOpen ? 'left-64 right-0' : 'left-16 right-0'
        }`}>
          <form onSubmit={handleSubmit} className="max-w-4xl mx-auto flex gap-2 items-end relative">
            <input
              type="file"
              ref={fileInputRef}
              accept="image/*"
              onChange={handleImageSelect}
              className="hidden"
              id="image-upload"
            />
            <div className="relative">
              <label
                htmlFor="image-upload"
                className="p-2 rounded-lg hover:bg-gray-100 cursor-pointer transition-colors flex-shrink-0 mb-0 block relative"
                title="Upload image"
              >
                <Paperclip className="w-5 h-5 text-gray-500" />
                {extractingText && (
                  <div className="absolute -top-1 -right-1 w-2 h-2 bg-blue-500 rounded-full animate-pulse"></div>
                )}
              </label>
              {/* Image Preview - floating above paperclip */}
              {imagePreview && (
                <div className="absolute bottom-full left-0 mb-2">
                  <div className="relative">
                    <img
                      src={imagePreview}
                      alt="Preview"
                      className="max-w-32 max-h-32 rounded-lg object-contain border border-gray-300 shadow-lg bg-white"
                      style={{ width: 'auto', height: 'auto' }}
                    />
                    <button
                      type="button"
                      onClick={handleRemoveImage}
                      className="absolute -top-1 -right-1 bg-red-500 hover:bg-red-600 text-white rounded-full p-0.5 transition-colors shadow-md"
                      title="Remove image"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              )}
            </div>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Type your message..."
              className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              disabled={loading}
            />
            <button
              type="submit"
              disabled={loading || (!input.trim() && !selectedImage)}
              className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 transition-colors"
            >
              <Send className="w-4 h-4" />
              Send
            </button>
          </form>
        </footer>
        </div>
      </div>
    </div>
  );
}

export default App;
