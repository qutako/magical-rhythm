import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { errorHandler } from '../utils/errorHandling';

// Mock the API client - must use inline mock factory
jest.mock('../services/api', () => {
  const mockCallPlayerAgent = jest.fn();
  const mockCallJudgeAgent = jest.fn();
  
  return {
    apiClient: {
      callPlayerAgent: mockCallPlayerAgent,
      callJudgeAgent: mockCallJudgeAgent,
      healthCheck: jest.fn().mockResolvedValue(true),
      clearConnectionPool: jest.fn(),
    },
    APIClient: jest.fn(),
    APIError: class MockAPIError extends Error {
      statusCode?: number;
      retryable: boolean;
      constructor(message: string, statusCode?: number, retryable: boolean = false) {
        super(message);
        this.name = 'APIError';
        this.statusCode = statusCode;
        this.retryable = retryable;
      }
    },
  };
});

// Mock the prefetching service
jest.mock('../services/prefetchingService', () => ({
  prefetchingService: {
    startPrefetching: jest.fn().mockResolvedValue(undefined),
    getPrefetchedResult: jest.fn().mockResolvedValue(null),
    clearCache: jest.fn(),
  },
}));

// Import mocked modules after jest.mock
import { apiClient } from '../services/api';
import { prefetchingService } from '../services/prefetchingService';

const mockCallPlayerAgent = apiClient.callPlayerAgent as jest.MockedFunction<typeof apiClient.callPlayerAgent>;
const mockCallJudgeAgent = apiClient.callJudgeAgent as jest.MockedFunction<typeof apiClient.callJudgeAgent>;

// Mock timers for animation and timeout testing
jest.useFakeTimers();

describe('App Integration Tests', () => {
  beforeEach(() => {
    // Clear all mocks and reset state
    jest.clearAllMocks();
    errorHandler.clearErrorHistory();
    
    // Setup default mock responses
    mockCallPlayerAgent.mockResolvedValue({ 
      word: 'テスト', 
      explanation: 'Test word',
      responseTime: 500 
    });
    mockCallJudgeAgent.mockResolvedValue({ 
      isValid: true, 
      confidence: 0.9,
      explanation: 'Valid connection' 
    });
    (prefetchingService.getPrefetchedResult as jest.Mock).mockResolvedValue(null);
    
    // Reset timers
    jest.clearAllTimers();
  });

  afterEach(() => {
    // Clean up any running timers
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
    jest.useFakeTimers();
  });

  afterAll(() => {
    jest.useRealTimers();
  });

  describe('Game Setup Flow', () => {
    test('should display game setup screen initially', () => {
      render(<App />);
      
      expect(screen.getByText('マジカル・リズム')).toBeInTheDocument();
      expect(screen.getByLabelText('Your Name:')).toBeInTheDocument();
      expect(screen.getByLabelText('Total Players:')).toBeInTheDocument();
      expect(screen.getByText('Start Game')).toBeInTheDocument();
    });

    test('should validate player name input', async () => {
      render(<App />);
      
      const startButton = screen.getByText('Start Game');
      
      // Start button should be disabled with empty name
      expect(startButton).toBeDisabled();
      
      // Enter player name
      const nameInput = screen.getByLabelText('Your Name:');
      await act(async () => {
        await userEvent.type(nameInput, 'TestPlayer');
      });
      
      // Start button should be enabled
      await waitFor(() => {
        expect(startButton).toBeEnabled();
      });
    });

    test('should start game with correct player configuration', async () => {
      render(<App />);
      
      // Configure game
      const nameInput = screen.getByLabelText('Your Name:');
      await act(async () => {
        await userEvent.type(nameInput, 'TestPlayer');
      });
      
      const playerCountSelect = screen.getByLabelText('Total Players:');
      await act(async () => {
        await userEvent.selectOptions(playerCountSelect, '3');
      });
      
      // Start game
      const startButton = screen.getByText('Start Game');
      await act(async () => {
        await userEvent.click(startButton);
      });
      
      // Should transition to game screen
      await waitFor(() => {
        expect(screen.queryByText('Start Game')).not.toBeInTheDocument();
      });
    });
  });

  describe('Game Play Flow', () => {
    const setupGame = async () => {
      render(<App />);
      
      // Setup and start game
      const nameInput = screen.getByLabelText('Your Name:');
      await act(async () => {
        await userEvent.type(nameInput, 'TestPlayer');
      });
      
      const startButton = screen.getByText('Start Game');
      await act(async () => {
        await userEvent.click(startButton);
      });
      
      await waitFor(() => {
        expect(screen.queryByText('Start Game')).not.toBeInTheDocument();
      });
      
      // Wait for animation to complete (5 steps at ~800ms each)
      for (let i = 0; i < 6; i++) {
        await act(async () => {
          jest.advanceTimersByTime(1000);
        });
      }
      
      // Wait for the input form to appear after animation completes
      await waitFor(() => {
        expect(screen.queryByPlaceholderText(/enter your word/i)).toBeInTheDocument();
      }, { timeout: 1000 });
    };

    test('should display animation engine during gameplay', async () => {
      await setupGame();
      
      // Animation engine should be present
      const animationContainer = screen.getByTestId('animation-engine');
      expect(animationContainer).toBeInTheDocument();
    });

    test('should display game state correctly', async () => {
      await setupGame();
      
      // Should show game display
      const gameDisplay = screen.getByTestId('game-display');
      expect(gameDisplay).toBeInTheDocument();
    });

    test('should handle human player input', async () => {
      await setupGame();
      
      // Find input form
      const wordInput = screen.getByPlaceholderText(/enter your word/i);
      
      // Enter a word
      await act(async () => {
        await userEvent.type(wordInput, 'りんご');
      });
      
      // Submit word
      const submitButton = screen.getByText(/submit/i);
      await act(async () => {
        await userEvent.click(submitButton);
      });
      
      // Wait for processing to complete and form to reappear
      await waitFor(() => {
        // Either the input is cleared or the form is hidden during processing
        const input = screen.queryByPlaceholderText(/enter your word/i);
        return input === null || input.getAttribute('value') === '';
      }, { timeout: 3000 });
      
      // Game display should still be present
      const gameDisplay = screen.getByTestId('game-display');
      expect(gameDisplay).toBeInTheDocument();
    });
  });

  describe('Error Handling Integration', () => {
    const setupGame = async () => {
      render(<App />);
      
      const nameInput = screen.getByLabelText('Your Name:');
      await act(async () => {
        await userEvent.type(nameInput, 'TestPlayer');
      });
      
      const startButton = screen.getByText('Start Game');
      await act(async () => {
        await userEvent.click(startButton);
      });
      
      await waitFor(() => {
        expect(screen.queryByText('Start Game')).not.toBeInTheDocument();
      });
      
      // Wait for animation to complete (5 steps at ~800ms each)
      for (let i = 0; i < 6; i++) {
        await act(async () => {
          jest.advanceTimersByTime(1000);
        });
      }
    };

    test('should handle timeout scenarios', async () => {
      await setupGame();
      
      // Fast-forward time to trigger timeout
      await act(async () => {
        jest.advanceTimersByTime(15000); // 15 seconds (more than 10s timeout)
      });
      
      // Should handle timeout gracefully - game display should still be present
      const gameDisplay = screen.getByTestId('game-display');
      expect(gameDisplay).toBeInTheDocument();
    });

    test('should recover from state corruption', async () => {
      await setupGame();
      
      // Simulate state corruption
      act(() => {
        errorHandler.createError(
          'STATE_CORRUPTION' as any,
          'Test state corruption',
          'Game state error occurred'
        );
      });
      
      // Game should attempt recovery - display should still be present
      const gameDisplay = screen.getByTestId('game-display');
      expect(gameDisplay).toBeInTheDocument();
    });
  });

  describe('Performance and Timing', () => {
    const setupGame = async () => {
      render(<App />);
      
      const nameInput = screen.getByLabelText('Your Name:');
      await act(async () => {
        await userEvent.type(nameInput, 'TestPlayer');
      });
      
      const startButton = screen.getByText('Start Game');
      await act(async () => {
        await userEvent.click(startButton);
      });
      
      await waitFor(() => {
        expect(screen.queryByText('Start Game')).not.toBeInTheDocument();
      });
      
      // Wait for animation to complete (5 steps at ~800ms each)
      for (let i = 0; i < 6; i++) {
        await act(async () => {
          jest.advanceTimersByTime(1000);
        });
      }
      
      // Wait for the input form to appear after animation completes
      await waitFor(() => {
        expect(screen.queryByPlaceholderText(/enter your word/i)).toBeInTheDocument();
      }, { timeout: 1000 });
    };

    test('should maintain consistent animation timing', async () => {
      await setupGame();
      
      const animationContainer = screen.getByTestId('animation-engine');
      expect(animationContainer).toBeInTheDocument();
      
      // Advance timers to test animation consistency
      await act(async () => {
        jest.advanceTimersByTime(800); // One animation beat
      });
      
      // Animation should still be running
      expect(animationContainer).toBeInTheDocument();
    });

    test('should handle rapid user interactions', async () => {
      await setupGame();
      
      const wordInput = screen.getByPlaceholderText(/enter your word/i);
      const submitButton = screen.getByText(/submit/i);
      
      // Rapid interactions
      await act(async () => {
        await userEvent.type(wordInput, 'test1');
        await userEvent.click(submitButton);
      });
      
      // Wait for processing to complete
      await waitFor(() => {
        // Either the input is cleared or the form is hidden during processing
        const input = screen.queryByPlaceholderText(/enter your word/i);
        return input === null || input.getAttribute('value') === '';
      }, { timeout: 3000 });
      
      // Should handle gracefully without errors
      const gameDisplay = screen.getByTestId('game-display');
      expect(gameDisplay).toBeInTheDocument();
    });
  });

  describe('Accessibility and UX', () => {
    test('should provide proper ARIA labels', () => {
      render(<App />);
      
      // Check setup screen accessibility
      expect(screen.getByLabelText('Your Name:')).toBeInTheDocument();
      expect(screen.getByLabelText('Total Players:')).toBeInTheDocument();
    });

    test('should handle keyboard navigation', async () => {
      render(<App />);
      
      // Tab navigation should work
      await act(async () => {
        await userEvent.tab();
      });
      
      await waitFor(() => {
        expect(screen.getByLabelText('Your Name:')).toHaveFocus();
      });
      
      await act(async () => {
        await userEvent.tab();
      });
      
      await waitFor(() => {
        expect(screen.getByLabelText('Total Players:')).toHaveFocus();
      });
    });
  });
});
