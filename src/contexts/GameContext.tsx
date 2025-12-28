// React Context for game state management
import React, { createContext, useContext, useReducer, ReactNode, useEffect, useCallback } from 'react';
import { GameState, GameAction, GameSession, Player, WordEntry } from '../types/game';
import { 
  validatePlayerElimination, 
  validateTurnProgression
} from '../utils/gameValidation';
import {
  getActivePlayers,
  shouldGameEnd,
  getWinner
} from '../utils/gameModels';
import { prefetchingService } from '../services/prefetchingService';
import { 
  errorHandler, 
  ErrorType, 
  ErrorSeverity
} from '../utils/errorHandling';

// Initial state
const initialState: GameState = {
  session: null,
  isLoading: false,
  error: null
};

// Game state reducer with comprehensive error handling
function gameReducer(state: GameState, action: GameAction): GameState {
  try {
    // Backup current state before making changes
    errorHandler.backupState(state);

    // Validate current state integrity
    const stateValidation = errorHandler.validateState(state);
    if (!stateValidation.isValid) {
      console.warn('State corruption detected:', stateValidation.errors);
      
      // Attempt to restore from backup
      const backup = errorHandler.restoreFromBackup();
      if (backup) {
        console.log('Restored state from backup');
        return backup;
      }
      
      // If no backup available, create error state
      const corruptionError = errorHandler.handleStateCorruption(stateValidation.errors, state);
      return {
        ...state,
        error: corruptionError.userMessage
      };
    }

    switch (action.type) {
      case 'START_GAME': {
        const { players, settings } = action.payload;
        
        // Validate input
        if (!players || !Array.isArray(players) || players.length < 2 || players.length > 4) {
          const error = errorHandler.createError(
            ErrorType.VALIDATION,
            'Invalid player configuration',
            'Invalid number of players. Please select 2-4 players.',
            ErrorSeverity.MEDIUM
          );
          return { ...state, error: error.userMessage };
        }

        const session: GameSession = {
          id: `game-${Date.now()}`,
          players,
          currentTurnIndex: 0,
          gamePhase: 'playing',
          wordHistory: [],
          startTime: new Date(),
          settings
        };

        return {
          ...state,
          session,
          error: null
        };
      }

      case 'NEXT_TURN': {
        if (!state.session) {
          const error = errorHandler.createError(
            ErrorType.STATE_CORRUPTION,
            'No active game session for turn progression',
            'Game session error. Please restart the game.',
            ErrorSeverity.HIGH
          );
          return { ...state, error: error.userMessage };
        }

        const validation = validateTurnProgression(state.session);
        if (!validation.isValid) {
          const error = errorHandler.createError(
            ErrorType.VALIDATION,
            validation.error || 'Invalid turn progression',
            'Unable to advance turn. The game will attempt to recover.',
            ErrorSeverity.MEDIUM
          );
          return { ...state, error: error.userMessage };
        }

        const updatedSession = {
          ...state.session,
          currentTurnIndex: validation.nextPlayerIndex!
        };

        return {
          ...state,
          session: updatedSession,
          error: null
        };
      }

      case 'ELIMINATE_PLAYER': {
        if (!state.session) {
          const error = errorHandler.createError(
            ErrorType.STATE_CORRUPTION,
            'No active game session for player elimination',
            'Game session error. Please restart the game.',
            ErrorSeverity.HIGH
          );
          return { ...state, error: error.userMessage };
        }

        const { playerId } = action.payload;
        const validation = validatePlayerElimination(playerId, state.session);
        
        if (!validation.isValid) {
          const error = errorHandler.createError(
            ErrorType.VALIDATION,
            validation.error || 'Invalid player elimination',
            'Unable to eliminate player. The game will continue.',
            ErrorSeverity.MEDIUM
          );
          return { ...state, error: error.userMessage };
        }

        // Update player status
        const updatedPlayers = state.session.players.map(player =>
          player.id === playerId
            ? { ...player, isEliminated: true, isActive: false }
            : player
        );

        let updatedSession = {
          ...state.session,
          players: updatedPlayers
        };

        // Check if game should end
        if (shouldGameEnd(updatedSession)) {
          updatedSession = {
            ...updatedSession,
            gamePhase: 'finished' as const
          };
        } else {
          // If current player was eliminated, advance to next turn
          if (state.session.players[state.session.currentTurnIndex].id === playerId) {
            const turnValidation = validateTurnProgression(updatedSession);
            if (turnValidation.isValid) {
              updatedSession = {
                ...updatedSession,
                currentTurnIndex: turnValidation.nextPlayerIndex!
              };
            }
          }
        }

        return {
          ...state,
          session: updatedSession,
          error: null
        };
      }

      case 'ADD_WORD': {
        if (!state.session) {
          const error = errorHandler.createError(
            ErrorType.STATE_CORRUPTION,
            'No active game session for word addition',
            'Game session error. Please restart the game.',
            ErrorSeverity.HIGH
          );
          return { ...state, error: error.userMessage };
        }

        const wordEntry = action.payload;
        
        // Validate word entry
        if (!wordEntry || !wordEntry.word || !wordEntry.playerId) {
          const error = errorHandler.createError(
            ErrorType.VALIDATION,
            'Invalid word entry',
            'Invalid word submission. Please try again.',
            ErrorSeverity.MEDIUM
          );
          return { ...state, error: error.userMessage };
        }

        const updatedSession = {
          ...state.session,
          wordHistory: [...state.session.wordHistory, wordEntry]
        };

        return {
          ...state,
          session: updatedSession,
          error: null
        };
      }

      case 'END_GAME': {
        if (!state.session) {
          const error = errorHandler.createError(
            ErrorType.STATE_CORRUPTION,
            'No active game session to end',
            'Game session error. Please restart the game.',
            ErrorSeverity.HIGH
          );
          return { ...state, error: error.userMessage };
        }

        const updatedSession = {
          ...state.session,
          gamePhase: 'finished' as const
        };

        return {
          ...state,
          session: updatedSession,
          error: null
        };
      }

      case 'CLEAR_ERROR': {
        return {
          ...state,
          error: null
        };
      }

      case 'RESET_GAME': {
        // Clear error handler state
        errorHandler.clearErrorHistory();
        prefetchingService.clearCache();
        
        return initialState;
      }

      case 'RECOVER_FROM_ERROR': {
        // Attempt to recover from the last backup
        const backup = errorHandler.restoreFromBackup();
        if (backup) {
          return {
            ...backup,
            error: null
          };
        }
        
        // If no backup, reset to initial state
        return initialState;
      }

      default:
        return state;
    }
  } catch (error) {
    console.error('Game reducer error:', error);
    
    const gameError = errorHandler.createError(
      ErrorType.UNKNOWN,
      error instanceof Error ? error.message : 'Unknown error occurred',
      'An unexpected error occurred. The game will attempt to recover.',
      ErrorSeverity.HIGH,
      { error, action }
    );

    // Attempt automatic recovery
    errorHandler.handleError(gameError);

    return {
      ...state,
      error: gameError.userMessage
    };
  }
}

// Context type
interface GameContextType {
  state: GameState;
  dispatch: React.Dispatch<GameAction>;
  // Convenience methods
  startGame: (players: Player[], settings: any) => void;
  nextTurn: () => void;
  eliminatePlayer: (playerId: string) => void;
  addWord: (wordEntry: WordEntry) => void;
  endGame: (winnerId: string) => void;
  resetGame: () => void;
  recoverFromError: () => void;
  // Computed values
  currentPlayer: Player | null;
  activePlayers: Player[];
  winner: Player | null;
  isGameActive: boolean;
  // Prefetching methods
  startPrefetching: (currentWord: string) => Promise<void>;
  getPrefetchedResult: (playerId: string, currentWord: string) => Promise<any>;
  // Error handling
  handleNetworkError: (error: any, context?: any) => void;
  handleTimeoutError: (timeoutMs: number, context?: any) => void;
  handleAIFailure: (aiType: 'player' | 'judge', error: any, context?: any) => void;
  clearError: () => void;
}

// Create context
const GameContext = createContext<GameContextType | undefined>(undefined);

// Provider component
interface GameProviderProps {
  children: ReactNode;
}

export function GameProvider({ children }: GameProviderProps) {
  const [state, dispatch] = useReducer(gameReducer, initialState);

  // Effect to handle prefetching when words are added
  useEffect(() => {
    if (state.session && state.session.wordHistory.length > 0) {
      const lastWord = state.session.wordHistory[state.session.wordHistory.length - 1];
      // Start prefetching for the next AI player
      const prefetchPromise = prefetchingService.startPrefetching(state.session, lastWord.word);
      if (prefetchPromise && typeof prefetchPromise.catch === 'function') {
        prefetchPromise.catch(error => {
          console.warn('Prefetching failed:', error);
        });
      }
    }
  }, [state.session]);

  // Effect to clear prefetch cache when game resets
  useEffect(() => {
    if (!state.session) {
      prefetchingService.clearCache();
    }
  }, [state.session]);

  // Convenience methods
  const startGame = (players: Player[], settings: any) => {
    dispatch({ type: 'START_GAME', payload: { players, settings } });
  };

  const nextTurn = () => {
    dispatch({ type: 'NEXT_TURN' });
  };

  const eliminatePlayer = (playerId: string) => {
    dispatch({ type: 'ELIMINATE_PLAYER', payload: { playerId } });
  };

  const addWord = (wordEntry: WordEntry) => {
    dispatch({ type: 'ADD_WORD', payload: wordEntry });
  };

  const endGame = (winnerId: string) => {
    dispatch({ type: 'END_GAME', payload: { winnerId } });
  };

  const resetGame = () => {
    dispatch({ type: 'RESET_GAME' });
  };

  const recoverFromError = () => {
    dispatch({ type: 'RECOVER_FROM_ERROR' });
  };

  // Error handling methods
  const handleNetworkError = useCallback((error: any, context?: any) => {
    const gameError = errorHandler.handleNetworkError(error, context);
    errorHandler.handleError(gameError);
  }, []);

  const handleTimeoutError = useCallback((timeoutMs: number, context?: any) => {
    const gameError = errorHandler.handleTimeoutError(timeoutMs, context);
    errorHandler.handleError(gameError);
  }, []);

  const handleAIFailure = useCallback((aiType: 'player' | 'judge', error: any, context?: any) => {
    const gameError = errorHandler.handleAIFailure(aiType, error, context);
    errorHandler.handleError(gameError);
  }, []);

  const clearError = useCallback(() => {
    dispatch({ type: 'CLEAR_ERROR' });
  }, []);

  // Prefetching methods
  const startPrefetching = async (currentWord: string): Promise<void> => {
    if (!state.session) return;
    
    try {
      await prefetchingService.startPrefetching(state.session, currentWord);
    } catch (error) {
      console.warn('Failed to start prefetching:', error);
    }
  };

  const getPrefetchedResult = async (playerId: string, currentWord: string) => {
    try {
      return await prefetchingService.getPrefetchedResult(playerId, currentWord);
    } catch (error) {
      console.warn('Failed to get prefetched result:', error);
      return null;
    }
  };

  // Computed values
  const currentPlayer = state.session 
    ? state.session.players[state.session.currentTurnIndex] || null
    : null;

  const activePlayers = state.session 
    ? getActivePlayers(state.session)
    : [];

  const winner = state.session 
    ? getWinner(state.session)
    : null;

  const isGameActive = state.session?.gamePhase === 'playing';

  const contextValue: GameContextType = {
    state,
    dispatch,
    startGame,
    nextTurn,
    eliminatePlayer,
    addWord,
    endGame,
    resetGame,
    recoverFromError,
    currentPlayer,
    activePlayers,
    winner,
    isGameActive,
    startPrefetching,
    getPrefetchedResult,
    handleNetworkError,
    handleTimeoutError,
    handleAIFailure,
    clearError
  };

  return (
    <GameContext.Provider value={contextValue}>
      {children}
    </GameContext.Provider>
  );
}

// Hook to use game context
export function useGame(): GameContextType {
  const context = useContext(GameContext);
  if (context === undefined) {
    throw new Error('useGame must be used within a GameProvider');
  }
  return context;
}