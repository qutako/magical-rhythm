// Property-based tests for AI prefetching behavior
// **Feature: magical-rhythm-web, Property 12: AI Prefetching Behavior**
// **Validates: Requirements 7.1, 7.2**

import * as fc from 'fast-check';
import { PrefetchingService } from '../prefetchingService';
import { GameSession, Player } from '../../types/game';

// Mock the API client module
jest.mock('../api', () => ({
  apiClient: {
    callPlayerAgent: jest.fn(),
    healthCheck: jest.fn(),
    getConnectionPoolStats: jest.fn(() => ({ size: 0, warmConnections: 0 })),
    clearConnectionPool: jest.fn(),
    warmUpConnections: jest.fn()
  }
}));

// Import the mocked API client
import { apiClient } from '../api';
const mockApiClient = apiClient as jest.Mocked<typeof apiClient>;

describe('AI Prefetching Service Property Tests', () => {
  let prefetchingService: PrefetchingService;

  beforeEach(() => {
    jest.clearAllMocks();
    prefetchingService = new PrefetchingService();
    
    // Setup default mock responses
    mockApiClient.callPlayerAgent.mockResolvedValue({
      word: 'テスト',
      responseTime: 1000
    });
    mockApiClient.healthCheck.mockResolvedValue(true);
    mockApiClient.getConnectionPoolStats.mockReturnValue({ size: 0, warmConnections: 0 });
  });

  afterEach(() => {
    prefetchingService.clearCache();
  });

  // Generators for test data
  const aiPersonaArb = fc.constantFrom('studious', 'gal', 'oldman');
  
  const playerArb = fc.record({
    id: fc.string({ minLength: 1, maxLength: 20 }).filter(s => s.trim().length > 0),
    type: fc.constant('ai' as const),
    name: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
    persona: aiPersonaArb,
    isActive: fc.constant(true),
    isEliminated: fc.constant(false),
    responseTime: fc.option(fc.integer({ min: 100, max: 3000 }), { nil: undefined })
  });

  const humanPlayerArb = fc.record({
    id: fc.string({ minLength: 1, maxLength: 20 }).filter(s => s.trim().length > 0),
    type: fc.constant('human' as const),
    name: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
    persona: fc.constant(undefined),
    isActive: fc.constant(true),
    isEliminated: fc.constant(false),
    responseTime: fc.option(fc.integer({ min: 100, max: 3000 }), { nil: undefined })
  });

  const gameSettingsArb = fc.record({
    totalPlayers: fc.integer({ min: 2, max: 4 }),
    turnTimeLimit: fc.integer({ min: 1000, max: 5000 }),
    animationSpeed: fc.integer({ min: 750, max: 1000 }),
    enablePrefetching: fc.boolean(),
    maxRetries: fc.integer({ min: 1, max: 10 })
  });

  const gameSessionArb = fc.record({
    id: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
    players: fc.oneof(
      // Scenario 1: Mix of human and AI players (at least 1 AI)
      fc.array(fc.oneof(playerArb, humanPlayerArb), { minLength: 2, maxLength: 4 })
        .filter(players => players.some(p => p.type === 'ai')),
      // Scenario 2: Only one AI player with humans
      fc.tuple(
        fc.array(humanPlayerArb, { minLength: 1, maxLength: 3 }),
        playerArb
      ).map(([humans, ai]) => [...humans, ai]),
      // Scenario 3: Multiple AI players
      fc.array(playerArb, { minLength: 2, maxLength: 4 })
    ).map(players => {
      // Ensure unique player IDs
      return players.map((player, index) => ({
        ...player,
        id: `player-${index}-${player.type}`
      }));
    }),
    currentTurnIndex: fc.nat(),
    gamePhase: fc.constant('playing' as const),
    wordHistory: fc.array(fc.record({
      word: fc.string({ minLength: 1, maxLength: 20 }).filter(s => s.trim().length > 0),
      playerId: fc.string({ minLength: 1, maxLength: 20 }).filter(s => s.trim().length > 0),
      timestamp: fc.date(),
      isValid: fc.boolean(),
      responseTime: fc.integer({ min: 100, max: 3000 })
    }), { maxLength: 10 }),
    startTime: fc.date(),
    settings: gameSettingsArb
  }).map(session => ({
    ...session,
    currentTurnIndex: session.currentTurnIndex % session.players.length
  }));

  const wordArb = fc.string({ minLength: 1, maxLength: 20 }).filter(s => s.trim().length > 0);

  test('Property 12: AI Prefetching Behavior - Feature: magical-rhythm-web, Property 12: AI Prefetching Behavior', () => {
    fc.assert(
      fc.asyncProperty(
        gameSessionArb,
        wordArb,
        async (gameSession, currentWord) => {
          // Clear cache and mocks for each property test iteration
          prefetchingService.clearCache();
          jest.clearAllMocks();
          
          // Reset mock implementation to default
          mockApiClient.callPlayerAgent.mockResolvedValue({
            word: 'テスト',
            responseTime: 1000
          });
          
          // Start prefetching
          await prefetchingService.startPrefetching(gameSession, currentWord);

          // Property: Prefetching behavior should be consistent with next AI player existence
          const nextAIPlayer = getNextAIPlayer(gameSession);
          
          // Give sufficient time for async operations to complete
          await new Promise(resolve => setTimeout(resolve, 200));
          
          if (nextAIPlayer) {
            // If there is a next AI player, prefetching should have started
            expect(mockApiClient.callPlayerAgent).toHaveBeenCalled();
            
            // At least one call should have been made with the current word
            const calls = mockApiClient.callPlayerAgent.mock.calls;
            const hasCallWithCurrentWord = calls.some(call => 
              call[0].previousWord === currentWord
            );
            expect(hasCallWithCurrentWord).toBe(true);
          } else {
            // If no next AI player exists, no prefetching should occur
            expect(mockApiClient.callPlayerAgent).not.toHaveBeenCalled();
          }
        }
      ),
      { numRuns: 10 } // Keep it manageable for CI
    );
  });

  test('Property: Prefetching cache management - duplicate requests should not create multiple cache entries', () => {
    fc.assert(
      fc.asyncProperty(
        gameSessionArb,
        wordArb,
        async (gameSession, currentWord) => {
          // Clear cache and mocks for each test iteration
          prefetchingService.clearCache();
          jest.clearAllMocks();
          
          // Check if there is a next AI player (this is the correct logic)
          const nextAIPlayer = getNextAIPlayer(gameSession);
          
          if (!nextAIPlayer) {
            return; // Skip if no next AI player
          }

          // Start prefetching multiple times with same parameters
          await Promise.all([
            prefetchingService.startPrefetching(gameSession, currentWord),
            prefetchingService.startPrefetching(gameSession, currentWord),
            prefetchingService.startPrefetching(gameSession, currentWord)
          ]);

          // Give time for async operations
          await new Promise(resolve => setTimeout(resolve, 100));

          // Should only call API once per unique player-word combination
          const callCount = mockApiClient.callPlayerAgent.mock.calls.filter(call =>
            call[0].previousWord === currentWord &&
            call[0].persona === nextAIPlayer.persona
          ).length;
          
          // Property: Duplicate requests should not result in multiple API calls
          expect(callCount).toBe(1);
        }
      ),
      { numRuns: 20 }
    );
  });

  test('Property: Prefetching timeout behavior - requests should timeout appropriately', () => {
    fc.assert(
      fc.asyncProperty(
        gameSessionArb,
        wordArb,
        fc.integer({ min: 100, max: 1000 }),
        async (gameSession, currentWord, delay) => {
          // Check if there is a next AI player (this is the correct logic)
          const nextAIPlayer = getNextAIPlayer(gameSession);
          
          if (!nextAIPlayer) {
            return; // Skip if no next AI player
          }

          // Mock a delayed response
          mockApiClient.callPlayerAgent.mockImplementation(
            () => new Promise(resolve => 
              setTimeout(() => resolve({ word: 'テスト', responseTime: delay }), delay)
            )
          );

          // Configure short timeout for testing
          prefetchingService.updateConfig({ prefetchTimeoutMs: 500 });

          await prefetchingService.startPrefetching(gameSession, currentWord);

          const result = await prefetchingService.getPrefetchedResult(
            nextAIPlayer.id,
            currentWord
          );

          if (delay > 500) {
            // Should timeout and return null
            expect(result).toBeNull();
          } else {
            // Should complete successfully
            expect(result).toBeDefined();
          }
        }
      ),
      { numRuns: 15 }
    );
  });

  test('Property: Cache cleanup - cache should be cleared appropriately', () => {
    fc.assert(
      fc.asyncProperty(
        gameSessionArb,
        wordArb,
        async (gameSession, currentWord) => {
          // Clear cache before starting this test
          prefetchingService.clearCache();
          jest.clearAllMocks();
          
          // Check if there is a next AI player (this is the correct logic)
          const nextAIPlayer = getNextAIPlayer(gameSession);
          
          if (!nextAIPlayer) {
            return; // Skip if no next AI player
          }

          // Start prefetching
          await prefetchingService.startPrefetching(gameSession, currentWord);
          
          // Give time for async operations
          await new Promise(resolve => setTimeout(resolve, 50));
          
          // Should have cache entries
          let stats = prefetchingService.getCacheStats();
          const initialSize = stats.size;
          
          if (initialSize > 0) {
            // Clear cache
            prefetchingService.clearCache();
            
            // Cache should be empty
            stats = prefetchingService.getCacheStats();
            expect(stats.size).toBe(0);
            expect(stats.keys).toHaveLength(0);
          }
        }
      ),
      { numRuns: 20 }
    );
  });

  // Helper function to get next AI player (mirrors the private method)
  function getNextAIPlayer(gameSession: GameSession): Player | null {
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
});