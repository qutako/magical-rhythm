import React, { useEffect, useRef, useCallback } from 'react';
import { useGame } from '../contexts/GameContext';

export interface GameTimerProps {
  onPlayerTimeout?: (playerId: string, playerType: 'human' | 'ai') => void;
}

export const GameTimer: React.FC<GameTimerProps> = ({ onPlayerTimeout }) => {
  const { 
    currentPlayer, 
    isGameActive, 
    state, 
    eliminatePlayer 
  } = useGame();
  
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const turnStartTimeRef = useRef<number | null>(null);

  // Handle player timeout
  const handlePlayerTimeout = useCallback(() => {
    if (!currentPlayer || !isGameActive || currentPlayer.isEliminated) {
      return;
    }

    // Call optional callback first
    if (onPlayerTimeout) {
      onPlayerTimeout(currentPlayer.id, currentPlayer.type);
    }

    // Eliminate the player who timed out
    eliminatePlayer(currentPlayer.id);
  }, [currentPlayer, isGameActive, onPlayerTimeout, eliminatePlayer]);

  // Start turn timer
  const startTurnTimer = useCallback(() => {
    // Clear any existing timer
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    if (!isGameActive || !currentPlayer || !state.session || currentPlayer.isEliminated) {
      return;
    }

    const turnTimeLimit = state.session.settings.turnTimeLimit;
    turnStartTimeRef.current = Date.now();

    // Set timeout for current player
    timerRef.current = setTimeout(() => {
      handlePlayerTimeout();
    }, turnTimeLimit);
  }, [isGameActive, currentPlayer, state.session, handlePlayerTimeout]);

  // Stop turn timer
  const stopTurnTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    turnStartTimeRef.current = null;
  }, []);

  // Effect to manage timer lifecycle based on current player
  useEffect(() => {
    if (isGameActive && currentPlayer && !currentPlayer.isEliminated) {
      startTurnTimer();
    } else {
      stopTurnTimer();
    }

    // Cleanup when dependencies change
    return () => {
      stopTurnTimer();
    };
  }, [isGameActive, currentPlayer, startTurnTimer, stopTurnTimer]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  // Note: useImperativeHandle removed as it was incorrectly implemented
  // Parent components can access timer utilities through props if needed

  // This component doesn't render anything visible
  return null;
};

export default GameTimer;