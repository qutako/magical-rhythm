// AI Prefetching Service
// Implements prefetching to begin AI processing when previous player responds

import { PlayerAgentRequest, PlayerAgentResponse } from '../types/api';
import { Player, GameSession } from '../types/game';
import { apiClient } from './api';

interface PrefetchResult {
  playerId: string;
  response: PlayerAgentResponse | null;
  error: Error | null;
  timestamp: number;
}

class PrefetchingService {
  private prefetchCache = new Map<string, Promise<PrefetchResult>>();
  private connectionPool = new Map<string, number>();
  private maxConcurrentRequests = 3;
  private prefetchTimeoutMs = 2500; // Slightly less than turn timer
  private pendingRequests = new Set<string>(); // Track pending requests to prevent race conditions

  constructor() {
    // Initialize connection pool for warm connections
    this.initializeConnectionPool();
  }

  private async initializeConnectionPool(): Promise<void> {
    // Pre-warm connections by making health checks
    try {
      const healthPromises = Array.from({ length: this.maxConcurrentRequests }, () =>
        apiClient.healthCheck()
      );
      await Promise.allSettled(healthPromises);
    } catch (error) {
      console.warn('Connection pool initialization failed:', error);
    }
  }

  /**
   * Start prefetching for the next AI player in turn order
   */
  async startPrefetching(
    gameSession: GameSession,
    currentWord: string
  ): Promise<void> {
    const nextAIPlayer = this.getNextAIPlayer(gameSession);
    
    if (!nextAIPlayer) {
      return; // No AI player to prefetch for
    }

    const prefetchKey = this.getPrefetchKey(nextAIPlayer.id, currentWord);
    
    // Check if request is already pending or cached to prevent race conditions
    if (this.prefetchCache.has(prefetchKey) || this.pendingRequests.has(prefetchKey)) {
      return;
    }

    // Mark request as pending
    this.pendingRequests.add(prefetchKey);

    const request: PlayerAgentRequest = {
      previousWord: currentWord,
      persona: nextAIPlayer.persona!,
      gameContext: this.getGameContext(gameSession)
    };

    const prefetchPromise = this.executePrefetch(nextAIPlayer.id, request);
    this.prefetchCache.set(prefetchKey, prefetchPromise);

    // Clean up pending request marker and cache after timeout
    setTimeout(() => {
      this.prefetchCache.delete(prefetchKey);
      this.pendingRequests.delete(prefetchKey);
    }, this.prefetchTimeoutMs + 1000);

    // Also clean up pending request marker when promise resolves/rejects
    prefetchPromise.finally(() => {
      this.pendingRequests.delete(prefetchKey);
    });
  }

  /**
   * Get prefetched result if available
   */
  async getPrefetchedResult(
    playerId: string,
    currentWord: string
  ): Promise<PlayerAgentResponse | null> {
    const prefetchKey = this.getPrefetchKey(playerId, currentWord);
    const prefetchPromise = this.prefetchCache.get(prefetchKey);

    if (!prefetchPromise) {
      return null;
    }

    try {
      const result = await prefetchPromise;
      
      // Clean up cache
      this.prefetchCache.delete(prefetchKey);
      
      if (result.error) {
        console.warn('Prefetch error for player', playerId, ':', result.error);
        return null;
      }
      
      return result.response;
    } catch (error) {
      console.warn('Failed to get prefetched result:', error);
      return null;
    }
  }

  /**
   * Execute the actual prefetch request
   */
  private async executePrefetch(
    playerId: string,
    request: PlayerAgentRequest
  ): Promise<PrefetchResult> {
    try {
      // Use timeout to prevent hanging prefetch requests
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Prefetch timeout')), this.prefetchTimeoutMs)
      );

      const responsePromise = apiClient.callPlayerAgent(request);
      const response = await Promise.race([responsePromise, timeoutPromise]);

      return {
        playerId,
        response,
        error: null,
        timestamp: Date.now()
      };
    } catch (error) {
      return {
        playerId,
        response: null,
        error: error instanceof Error ? error : new Error('Unknown prefetch error'),
        timestamp: Date.now()
      };
    }
  }

  /**
   * Get the next AI player in turn order
   */
  private getNextAIPlayer(gameSession: GameSession): Player | null {
    const activePlayers = gameSession.players.filter(p => p.isActive && !p.isEliminated);
    const currentIndex = gameSession.currentTurnIndex;
    
    // Look ahead in turn order for the next AI player
    for (let i = 1; i < activePlayers.length; i++) {
      const nextIndex = (currentIndex + i) % activePlayers.length;
      const nextPlayer = activePlayers[nextIndex];
      
      if (nextPlayer && nextPlayer.type === 'ai' && nextPlayer.persona) {
        return nextPlayer;
      }
    }
    
    return null;
  }

  /**
   * Get game context for AI request
   */
  private getGameContext(gameSession: GameSession): string[] {
    // Return last 3 words for context (minimal to reduce token usage)
    return gameSession.wordHistory
      .slice(-3)
      .map(entry => entry.word);
  }

  /**
   * Generate cache key for prefetch requests
   */
  private getPrefetchKey(playerId: string, currentWord: string): string {
    return `${playerId}:${currentWord}`;
  }

  /**
   * Clear all prefetch cache (useful for game reset)
   */
  clearCache(): void {
    this.prefetchCache.clear();
    this.pendingRequests.clear();
  }

  /**
   * Get cache statistics for monitoring
   */
  getCacheStats(): { size: number; keys: string[]; activeRequests: number; pendingRequests: number } {
    return {
      size: this.prefetchCache.size,
      keys: Array.from(this.prefetchCache.keys()),
      activeRequests: this.prefetchCache.size,
      pendingRequests: this.pendingRequests.size
    };
  }

  /**
   * Update prefetch configuration
   */
  updateConfig(config: {
    maxConcurrentRequests?: number;
    prefetchTimeoutMs?: number;
  }): void {
    if (config.maxConcurrentRequests !== undefined) {
      this.maxConcurrentRequests = config.maxConcurrentRequests;
    }
    if (config.prefetchTimeoutMs !== undefined) {
      this.prefetchTimeoutMs = config.prefetchTimeoutMs;
    }
  }
}

// Export singleton instance
export const prefetchingService = new PrefetchingService();

// Export class for testing
export { PrefetchingService };