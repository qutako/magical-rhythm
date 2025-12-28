// Hook for AI prefetching integration
import { useCallback, useEffect, useRef } from 'react';
import { useGame } from '../contexts/GameContext';
import { apiClient } from '../services/api';
import { prefetchingService } from '../services/prefetchingService';
import { PlayerAgentRequest, PlayerAgentResponse } from '../types/api';
import { Player } from '../types/game';

interface UseAIPrefetchingReturn {
  getAIResponse: (player: Player, previousWord: string) => Promise<PlayerAgentResponse>;
  isPrefetchingActive: boolean;
  prefetchStats: { cacheSize: number; connectionPoolSize: number };
}

export function useAIPrefetching(): UseAIPrefetchingReturn {
  const { state, getPrefetchedResult } = useGame();
  const prefetchingActiveRef = useRef(false);

  // Initialize connection pool on mount
  useEffect(() => {
    apiClient.warmUpConnections(3).catch(error => {
      console.warn('Failed to warm up connections:', error);
    });

    return () => {
      // Cleanup connections on unmount
      apiClient.clearConnectionPool();
    };
  }, []);

  // Track prefetching activity
  useEffect(() => {
    prefetchingActiveRef.current = state.session?.gamePhase === 'playing';
  }, [state.session?.gamePhase]);

  /**
   * Get AI response, using prefetched result if available
   */
  const getAIResponse = useCallback(async (
    player: Player, 
    previousWord: string
  ): Promise<PlayerAgentResponse> => {
    if (!player.persona) {
      throw new Error('AI player must have a persona');
    }

    // Try to get prefetched result first
    const prefetchedResult = await getPrefetchedResult(player.id, previousWord);
    
    if (prefetchedResult) {
      console.log(`Using prefetched result for player ${player.id}`);
      return prefetchedResult;
    }

    // Fall back to direct API call if no prefetched result
    console.log(`Making direct API call for player ${player.id}`);
    
    const request: PlayerAgentRequest = {
      previousWord,
      persona: player.persona,
      gameContext: state.session?.wordHistory.slice(-3).map(entry => entry.word) || []
    };

    try {
      return await apiClient.callPlayerAgentWithPrefetch(request);
    } catch (error) {
      console.error('AI response failed:', error);
      
      // Fallback response to keep game flowing
      const fallbackWords = {
        studious: '学習',
        gal: 'かわいい',
        oldman: '昔'
      };
      
      return {
        word: fallbackWords[player.persona],
        responseTime: 2000 // Max response time
      };
    }
  }, [getPrefetchedResult, state.session?.wordHistory]);

  /**
   * Get prefetching statistics for monitoring
   */
  const prefetchStats = {
    cacheSize: prefetchingService.getCacheStats().size,
    connectionPoolSize: apiClient.getConnectionPoolStats().size
  };

  return {
    getAIResponse,
    isPrefetchingActive: prefetchingActiveRef.current,
    prefetchStats
  };
}