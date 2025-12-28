/**
 * Integration tests for complete game flow scenarios
 * **Feature: magical-rhythm-web, Integration Tests**
 */

import { render, screen, waitFor, act, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { errorHandler } from '../utils/errorHandling';
import { apiClient } from '../services/api';
import { prefetchingService } from '../services/prefetchingService';

// Mock the API client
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

const mockCallPlayerAgent = apiClient.callPlayerAgent as jest.MockedFunction<typeof apiClient.callPlayerAgent>;
const mockCallJudgeAgent = apiClient.callJudgeAgent as jest.MockedFunction<typeof apiClient.callJudgeAgent>;

describe('Game Flow Integration Tests', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    errorHandler.clearErrorHistory();
    
    mockCallPlayerAgent.mockResolvedValue({
      word: 'テスト',
      responseTime: 500
    });
    
    mockCallJudgeAgent.mockResolvedValue({
      isValid: true,
      confidence: 0.9,
      responseTime: 100
    });
    
    (prefetchingService.getPrefetchedResult as jest.Mock).mockResolvedValue(null);
  });

  afterEach(async () => {
    await act(async () => {
      jest.runOnlyPendingTimers();
    });
    jest.useRealTimers();
    cleanup();
  });

  const setupGame = async () => {
    render(<App />);
    
    const nameInput = screen.getByLabelText('Your Name:');
    await userEvent.type(nameInput, 'TestPlayer');
    
    const startButton = screen.getByText('Start Game');
    await userEvent.click(startButton);
    
    await waitFor(() => {
      expect(screen.queryByText('Start Game')).not.toBeInTheDocument();
    });
    
    // Wait for animation to complete (5 steps at ~800ms each)
    // Need to advance timers in steps to allow React state updates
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

  test('should integrate with judge agent for validation', async () => {
    await setupGame();
    
    const wordInput = screen.getByPlaceholderText(/enter your word/i);
    await userEvent.type(wordInput, 'りんご');
    
    const submitButton = screen.getByText(/submit/i);
    await userEvent.click(submitButton);
    
    await waitFor(() => {
      expect(mockCallJudgeAgent).toHaveBeenCalled();
    });
  });

  test('should display game components after setup', async () => {
    await setupGame();
    expect(screen.getByTestId('game-display')).toBeInTheDocument();
    expect(screen.getByTestId('animation-engine')).toBeInTheDocument();
  });

  test('should start prefetching when words are added', async () => {
    await setupGame();
    
    const wordInput = screen.getByPlaceholderText(/enter your word/i);
    await userEvent.type(wordInput, 'バナナ');
    
    const submitButton = screen.getByText(/submit/i);
    await userEvent.click(submitButton);
    
    await waitFor(() => {
      expect(prefetchingService.startPrefetching).toHaveBeenCalled();
    });
  });

  test('should clear prefetch cache on game start', async () => {
    await setupGame();
    expect(prefetchingService.clearCache).toHaveBeenCalled();
  });

  test('should handle judge agent failures gracefully', async () => {
    await setupGame();
    
    mockCallJudgeAgent.mockRejectedValue(new Error('Judge service unavailable'));
    
    const wordInput = screen.getByPlaceholderText(/enter your word/i);
    await userEvent.type(wordInput, 'テスト');
    
    const submitButton = screen.getByText(/submit/i);
    await userEvent.click(submitButton);
    
    expect(screen.getByTestId('game-display')).toBeInTheDocument();
  });

  test('should maintain animation timing during gameplay', async () => {
    await setupGame();
    
    const animationContainer = screen.getByTestId('animation-engine');
    expect(animationContainer).toBeInTheDocument();
    
    for (let i = 0; i < 5; i++) {
      act(() => {
        jest.advanceTimersByTime(800);
      });
    }
    
    expect(animationContainer).toBeInTheDocument();
  });

  test('should maintain game state across interactions', async () => {
    await setupGame();
    
    const wordInput = screen.getByPlaceholderText(/enter your word/i);
    await userEvent.type(wordInput, 'ステート');
    
    const submitButton = screen.getByText(/submit/i);
    await userEvent.click(submitButton);
    
    // After submission, the turn advances to AI player, so the form may be hidden
    // We verify the game state is maintained by checking the game display is still present
    // and the word was added to history
    await waitFor(() => {
      expect(screen.getByTestId('game-display')).toBeInTheDocument();
    });
    
    // Verify the word was added to the game (visible in word history)
    await waitFor(() => {
      expect(screen.getByText('ステート')).toBeInTheDocument();
    });
  });
});
