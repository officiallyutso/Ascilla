import React, { useState, useEffect } from 'react';
import { MessageSquare, Plus, Menu, X } from 'lucide-react';

interface ChatHistory {
  id: string;
  title: string;
  messages: Array<{ role: string; content: string }>;
  timestamp: number;
}

interface SidebarProps {
  isOpen: boolean;
  onToggle: () => void;
  onNewChat: () => void;
  onSelectChat: (chatId: string) => void;
  currentChatId: string | null;
}

export const Sidebar = ({ isOpen, onToggle, onNewChat, onSelectChat, currentChatId }: SidebarProps) => {
  const [chatHistory, setChatHistory] = useState<ChatHistory[]>([]);
  const [showContent, setShowContent] = useState(false);

  useEffect(() => {
    // Load chat history from localStorage
    const savedHistory = localStorage.getItem('chatHistory');
    if (savedHistory) {
      try {
        setChatHistory(JSON.parse(savedHistory));
      } catch (e) {
        console.error('Error loading chat history:', e);
      }
    }
  }, []);

  // Listen for chat history updates
  useEffect(() => {
    const handleStorageChange = () => {
      const savedHistory = localStorage.getItem('chatHistory');
      if (savedHistory) {
        try {
          setChatHistory(JSON.parse(savedHistory));
        } catch (e) {
          console.error('Error loading chat history:', e);
        }
      }
    };

    window.addEventListener('storage', handleStorageChange);
    // Also check periodically for updates from same window
    const interval = setInterval(handleStorageChange, 1000);

    return () => {
      window.removeEventListener('storage', handleStorageChange);
      clearInterval(interval);
    };
  }, []);

  const getChatTitle = (messages: Array<{ role: string; content: string }>) => {
    if (messages.length === 0) return 'New Chat';
    const firstUserMessage = messages.find(m => m.role === 'user');
    if (firstUserMessage) {
      const title = firstUserMessage.content.substring(0, 50);
      return title.length < firstUserMessage.content.length ? title + '...' : title;
    }
    return 'New Chat';
  };

  const formatTime = (timestamp: number) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));

    if (days === 0) {
      return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    } else if (days === 1) {
      return 'Yesterday';
    } else if (days < 7) {
      return date.toLocaleDateString('en-US', { weekday: 'short' });
    } else {
      return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
  };

  // Handle content fade-in after expansion
  useEffect(() => {
    if (isOpen) {
      // Wait for expansion animation to complete (300ms) then fade in content
      const timer = setTimeout(() => {
        setShowContent(true);
      }, 300);
      return () => clearTimeout(timer);
    } else {
      // Hide content immediately when collapsing
      setShowContent(false);
    }
  }, [isOpen]);

  return (
    <div className={`fixed left-0 top-0 h-screen bg-gray-900 border-r border-gray-800 flex flex-col transition-all duration-300 ease-in-out z-50 shadow-xl ${
      isOpen ? 'w-64' : 'w-16'
    }`}>
      {/* Header section - icons stay in same position */}
      <div className="p-4 border-b border-gray-800 flex items-center">
        <button
          onClick={onToggle}
          className="p-2 rounded-lg hover:bg-gray-800 transition-colors flex-shrink-0 w-9 h-9 flex items-center justify-center"
          title={isOpen ? 'Close sidebar' : 'Open sidebar'}
        >
          {isOpen ? (
            <X className="w-5 h-5 text-gray-400" />
          ) : (
            <Menu className="w-5 h-5 text-gray-400" />
          )}
        </button>
        {isOpen && (
          <div className="flex-1 flex items-center justify-between ml-4">
            <h2 className={`text-white font-semibold transition-opacity duration-200 ${
              showContent ? 'opacity-100' : 'opacity-0'
            }`}>
            </h2>
          </div>
        )}
      </div>

      {/* New Chat button - icon stays in same position */}
      <div className="m-4 flex items-center" style={{ minHeight: '36px', height: '36px' }}>
        <button
          onClick={onNewChat}
          className="p-2 rounded-lg hover:bg-gray-800 transition-colors flex-shrink-0 w-9 h-9 flex items-center justify-center"
          title={isOpen ? 'New Chat' : 'New chat'}
        >
          <Plus className="w-5 h-5 text-gray-400" />
        </button>
        {isOpen && (
          <span 
            onClick={onNewChat}
            className={`ml-3 text-gray-300 cursor-pointer hover:text-white transition-opacity duration-200 ${
              showContent ? 'opacity-100' : 'opacity-0'
            }`}
          >
            New Chat
          </span>
        )}
      </div>

      {/* Chat history */}
      <div className="flex-1 overflow-y-auto min-h-0">
        {isOpen && (
          <div className={`transition-opacity duration-200 ${
            showContent ? 'opacity-100' : 'opacity-0'
          }`}>
            {chatHistory.length === 0 ? (
              <div className="p-4 text-center text-gray-500 text-sm">
                No chat history yet
              </div>
            ) : (
              <div className="space-y-1 p-2">
                {chatHistory.map((chat) => (
                  <button
                    key={chat.id}
                    onClick={() => onSelectChat(chat.id)}
                    className={`w-full text-left p-3 rounded-lg transition-colors ${
                      currentChatId === chat.id
                        ? 'bg-gray-800 text-white'
                        : 'text-gray-300 hover:bg-gray-800'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <MessageSquare className="w-4 h-4 mt-0.5 flex-shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{chat.title}</p>
                        <p className="text-xs opacity-70 mt-1">{formatTime(chat.timestamp)}</p>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

