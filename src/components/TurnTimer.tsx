import React, { useEffect, useRef, useCallback } from 'react';
import { useGame } from '../contexts/GameContext';

export interface TurnTimerProps {
  turnTimeLimit: number; // milliseconds
  onTimeout: (playerId: string) => void;
  isActive: boolean;
}

export const TurnTimer: React.FC<TurnTimerProps> = ({
  turnTimeLimit,
  onTimeout,
  isActive
}) => {
  const { currentPlayer } = useGame();
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const startTimeRef = useRef<number | null>(null);

  // Handle timeout callback
  const handleTimeout = useCallback(() => {
    if (currentPlayer && isActive) {
      onTimeout(currentPlayer.id);
    }
  }, [currentPlayer, isActive, onTimeout]);

  // Start timer when turn begins
  const startTimer = useCallback(() => {
    // Clear any existing timer
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }

    if (!isActive || !currentPlayer) {
      return;
    }

    startTimeRef.current = Date.now();
    
    // Set timeout for turn elimination
    timerRef.current = setTimeout(() => {
      handleTimeout();
    }, turnTimeLimit);
  }, [isActive, currentPlayer, turnTimeLimit, handleTimeout]);

  // Stop timer
  const stopTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startTimeRef.current = null;
  }, []);

  // Effect to manage timer lifecycle
  useEffect(() => {
    if (isActive && currentPlayer) {
      startTimer();
    } else {
      stopTimer();
    }

    // Cleanup on unmount or dependency change
    return () => {
      stopTimer();
    };
  }, [isActive, currentPlayer, startTimer, stopTimer]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  // This component doesn't render anything visible
  return null;
};

export default TurnTimer;