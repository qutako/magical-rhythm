import React, { useState, useEffect, useCallback } from 'react';
import { useGame } from '../contexts/GameContext';
import { errorHandler, ErrorType, ErrorSeverity } from '../utils/errorHandling';
import './PlayerInputForm.css';

export interface PlayerInputFormProps {
  onSubmitWord: (word: string) => void;
  turnTimeLimit: number; // milliseconds
  onPlayerTimeout?: (playerId: string) => void;
}

export interface InputFormState {
  inputValue: string;
  isActive: boolean;
  timeRemaining: number;
  isSubmitting: boolean;
}

export const PlayerInputForm: React.FC<PlayerInputFormProps> = ({
  onSubmitWord,
  turnTimeLimit,
  onPlayerTimeout
}) => {
  const gameContext = useGame();
  const [inputValue, setInputValue] = useState('');
  const [timeRemaining, setTimeRemaining] = useState(turnTimeLimit);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [inputError, setInputError] = useState<string | null>(null);

  // Safely extract values from context with fallbacks
  const currentPlayer = gameContext?.currentPlayer || null;
  const isGameActive = gameContext?.isGameActive || false;
  
  // Memoize callback functions to prevent dependency changes on every render
  const eliminatePlayerFn = React.useMemo(
    () => gameContext?.eliminatePlayer || (() => {}),
    [gameContext?.eliminatePlayer]
  );
  const handleTimeoutErrorFn = React.useMemo(
    () => gameContext?.handleTimeoutError || (() => {}),
    [gameContext?.handleTimeoutError]
  );
  const clearErrorFn = React.useMemo(
    () => gameContext?.clearError || (() => {}),
    [gameContext?.clearError]
  );

  // Determine if form should be active
  // Also check that player has a valid ID (not just whitespace)
  const isActive = isGameActive && 
                   currentPlayer?.type === 'human' && 
                   !currentPlayer?.isEliminated &&
                   currentPlayer?.id?.trim().length > 0;

  // Reset form when turn changes
  useEffect(() => {
    if (isActive) {
      setInputValue('');
      setTimeRemaining(turnTimeLimit);
      setIsSubmitting(false);
      setInputError(null);
      clearErrorFn(); // Clear any previous errors
    }
  }, [currentPlayer?.id, isActive, turnTimeLimit, clearErrorFn]);

  // Clear input after successful submission
  useEffect(() => {
    if (!isActive && inputValue && !isSubmitting) {
      // Clear input when form becomes inactive (turn ended)
      setInputValue('');
    }
  }, [isActive, inputValue, isSubmitting]);

  // Handle timeout elimination
  const handleTimeout = useCallback(() => {
    if (currentPlayer && isActive) {
      try {
        // Log timeout error if available
        handleTimeoutErrorFn(turnTimeLimit, {
          playerId: currentPlayer.id,
          playerType: currentPlayer.type,
          inputValue: inputValue.trim()
        });

        if (onPlayerTimeout) {
          onPlayerTimeout(currentPlayer.id);
        }
        eliminatePlayerFn(currentPlayer.id);
      } catch (error) {
        console.error('Error handling timeout:', error);
        // Still eliminate the player even if error logging fails
        eliminatePlayerFn(currentPlayer.id);
      }
    }
  }, [currentPlayer, isActive, onPlayerTimeout, eliminatePlayerFn, handleTimeoutErrorFn, turnTimeLimit, inputValue]);

  // Countdown timer with timeout handling
  useEffect(() => {
    if (!isActive || timeRemaining <= 0) {
      if (timeRemaining <= 0 && isActive) {
        // Time's up - eliminate player
        handleTimeout();
      }
      return;
    }

    const timer = setInterval(() => {
      setTimeRemaining(prev => {
        const newTime = prev - 100; // Update every 100ms for smooth countdown
        if (newTime <= 0) {
          // Will trigger timeout handling in next effect cycle
          return 0;
        }
        return newTime;
      });
    }, 100);

    return () => clearInterval(timer);
  }, [isActive, timeRemaining, handleTimeout]);

  // Input validation and sanitization with enhanced error handling
  const validateInput = useCallback((input: string): { isValid: boolean; error?: string } => {
    try {
      const trimmed = input.trim();
      
      if (!trimmed || trimmed.length === 0) {
        return { isValid: false, error: 'Word cannot be empty' };
      }
      
      if (trimmed.length > 50) {
        return { isValid: false, error: 'Word is too long (max 50 characters)' };
      }
      
      // Allow letters, numbers, and spaces (including Japanese characters)
      // This regex allows Unicode letters, numbers, and spaces
      // Single digits like "0" should be valid
      if (!/^[a-zA-Z0-9\s\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]+$/.test(trimmed)) {
        return { isValid: false, error: 'Word contains invalid characters' };
      }
      
      return { isValid: true };
    } catch (error) {
      console.error('Input validation error:', error);
      return { isValid: false, error: 'Unable to validate input. Please try again.' };
    }
  }, []);

  // Handle form submission with error recovery
  const handleSubmit = useCallback((e: React.FormEvent) => {
    e.preventDefault();
    
    if (!isActive || isSubmitting) {
      return;
    }

    try {
      const validation = validateInput(inputValue);
      if (!validation.isValid) {
        setInputError(validation.error || 'Invalid input');
        
        // Log validation error if error handler is available
        if (typeof errorHandler?.createError === 'function') {
          errorHandler.createError(
            ErrorType.VALIDATION,
            `Input validation failed: ${validation.error}`,
            validation.error || 'Invalid input',
            ErrorSeverity.LOW,
            { inputValue, playerId: currentPlayer?.id }
          );
        }
        return;
      }

      setIsSubmitting(true);
      setInputError(null);
      
      // Submit the word - make this synchronous for tests
      onSubmitWord(inputValue.trim());
      
      // Clear input immediately after successful submission
      setInputValue('');
      
    } catch (error) {
      console.error('Word submission error:', error);
      setInputError('Failed to submit word. Please try again.');
      
      // Log submission error if error handler is available
      if (typeof errorHandler?.createError === 'function') {
        errorHandler.createError(
          ErrorType.NETWORK,
          `Word submission failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
          'Failed to submit word. Please try again.',
          ErrorSeverity.MEDIUM,
          { inputValue, playerId: currentPlayer?.id, error }
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  }, [inputValue, isActive, isSubmitting, validateInput, onSubmitWord, currentPlayer?.id]);

  // Handle input change with error clearing
  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (!isActive) {
      return;
    }
    setInputValue(e.target.value);
    
    // Clear input error when user starts typing
    if (inputError) {
      setInputError(null);
    }
  }, [isActive, inputError]);

  // Calculate progress percentage for visual timer
  const progressPercentage = (timeRemaining / turnTimeLimit) * 100;

  return (
    <div className={`player-input-form ${isActive ? 'active' : 'disabled'}`}>
      <form onSubmit={handleSubmit}>
        <div className="input-container">
          <input
            type="text"
            value={inputValue}
            onChange={handleInputChange}
            disabled={!isActive || isSubmitting}
            placeholder={isActive ? "Enter your word..." : "Wait for your turn..."}
            className="word-input"
            autoComplete="off"
            maxLength={50}
          />
          <button
            type="submit"
            disabled={!isActive || isSubmitting || !inputValue.trim()}
            className="submit-button"
          >
            {isSubmitting ? 'Submitting...' : 'Submit'}
          </button>
        </div>
        
        {isActive && (
          <div className="timer-container">
            <div className="timer-bar">
              <div 
                className="timer-progress"
                style={{ width: `${progressPercentage}%` }}
              />
            </div>
            <div className="timer-text">
              {Math.ceil(timeRemaining / 1000)}s remaining
            </div>
          </div>
        )}
        
        {inputError && (
          <div className="input-error">
            {inputError}
          </div>
        )}
      </form>
    </div>
  );
};

export default PlayerInputForm;