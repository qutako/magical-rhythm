/**
 * Property tests for game models - Win Condition Detection
 * Feature: magical-rhythm-web, Property 11: Win Condition Detection
 */

import * as fc from 'fast-check';
import { 
  shouldGameEnd, 
  getWinner, 
  getActivePlayers,
  createPlayer,
  createGameSession,
  createDefaultGameSettings
} from '../gameModels';
import { GameSession, Player, AIPersona } from '../../types/game';

describe('Game Models Property Tests', () => {
  
  // Generators for property testing
  const aiPersonaArb = fc.constantFrom('studious', 'gal', 'oldman') as fc.Arbitrary<AIPersona>;
  
  const playerArb: fc.Arbitrary<Player> = fc.oneof(
    // Human player
    fc.record({
      id: fc.string({ minLength: 1, maxLength: 20 }),
      type: fc.constant('human' as const),
      name: fc.string({ minLength: 1, maxLength: 30 }),
      isActive: fc.boolean(),
      isEliminated: fc.boolean(),
      responseTime: fc.option(fc.integer({ min: 100, max: 5000 }))
    }),
    // AI player
    fc.record({
      id: fc.string({ minLength: 1, maxLength: 20 }),
      type: fc.constant('ai' as const),
      name: fc.string({ minLength: 1, maxLength: 30 }),
      persona: aiPersonaArb,
      isActive: fc.boolean(),
      isEliminated: fc.boolean(),
      responseTime: fc.option(fc.integer({ min: 100, max: 5000 }))
    })
  );

  const gameSessionArb = fc.record({
    players: fc.array(playerArb, { minLength: 2, maxLength: 4 }),
    currentTurnIndex: fc.integer({ min: 0, max: 3 }),
    gamePhase: fc.constantFrom('setup', 'playing', 'finished'),
    wordHistory: fc.constant([]), // Simplified for testing
    startTime: fc.constant(new Date()),
    settings: fc.constant(createDefaultGameSettings(3))
  }).map(base => ({
    ...base,
    id: `test-session-${Math.random().toString(36).substring(7)}`,
    currentTurnIndex: Math.min(base.currentTurnIndex, base.players.length - 1)
  })) as fc.Arbitrary<GameSession>;

  test('Property 11: Win Condition Detection - Feature: magical-rhythm-web, Property 11: Win Condition Detection', () => {
    /**
     * **Validates: Requirements 6.4**
     * 
     * For any game state where only one player remains active, 
     * the system should declare that player the winner and end the game.
     */
    fc.assert(fc.property(
      gameSessionArb,
      (session) => {
        const activePlayers = getActivePlayers(session);
        const shouldEnd = shouldGameEnd(session);
        const winner = getWinner(session);

        // Property 1: Game should end if and only if there's at most one active player
        if (activePlayers.length <= 1) {
          expect(shouldEnd).toBe(true);
        } else {
          expect(shouldEnd).toBe(false);
        }

        // Property 2: Winner should be declared if and only if there's exactly one active player
        if (activePlayers.length === 1) {
          expect(winner).not.toBeNull();
          expect(winner).toBe(activePlayers[0]);
          expect(winner!.isActive).toBe(true);
          expect(winner!.isEliminated).toBe(false);
        } else {
          expect(winner).toBeNull();
        }

        // Property 3: If there are no active players, game should end but no winner
        if (activePlayers.length === 0) {
          expect(shouldEnd).toBe(true);
          expect(winner).toBeNull();
        }

        // Property 4: Active players should be consistent with player states
        activePlayers.forEach(player => {
          expect(player.isActive).toBe(true);
          expect(player.isEliminated).toBe(false);
        });

        return true;
      }
    ), { numRuns: 100 });
  });

  test('Property 11a: Win Condition Edge Cases', () => {
    /**
     * **Validates: Requirements 6.4**
     * 
     * Test specific edge cases for win condition detection
     */
    fc.assert(fc.property(
      fc.integer({ min: 2, max: 4 }), // number of players
      fc.integer({ min: 0, max: 4 }), // number of eliminated players
      (totalPlayers, eliminatedCount) => {
        // Create players with controlled elimination states
        const players: Player[] = [];
        for (let i = 0; i < totalPlayers; i++) {
          const isEliminated = i < eliminatedCount;
          players.push(createPlayer(
            `player-${i}`,
            `Player ${i}`,
            i % 2 === 0 ? 'human' : 'ai',
            i % 2 === 1 ? (['studious', 'gal', 'oldman'] as AIPersona[])[i % 3] : undefined
          ));
          players[i].isEliminated = isEliminated;
          players[i].isActive = !isEliminated;
        }

        const session: GameSession = {
          id: 'test-session',
          players,
          currentTurnIndex: 0,
          gamePhase: 'playing',
          wordHistory: [],
          startTime: new Date(),
          settings: createDefaultGameSettings(totalPlayers)
        };

        const activePlayers = getActivePlayers(session);
        const activeCount = totalPlayers - eliminatedCount;
        
        // Property: Active player count should match expected
        expect(activePlayers.length).toBe(Math.max(0, activeCount));

        // Property: Win condition should be correct based on active count
        if (activeCount <= 1) {
          expect(shouldGameEnd(session)).toBe(true);
          if (activeCount === 1) {
            const winner = getWinner(session);
            expect(winner).not.toBeNull();
            expect(activePlayers).toContain(winner);
          } else {
            expect(getWinner(session)).toBeNull();
          }
        } else {
          expect(shouldGameEnd(session)).toBe(false);
          expect(getWinner(session)).toBeNull();
        }

        return true;
      }
    ), { numRuns: 100 });
  });

  test('Property 11b: Win Condition Consistency', () => {
    /**
     * **Validates: Requirements 6.4**
     * 
     * Test that win condition detection is consistent across multiple calls
     */
    fc.assert(fc.property(
      gameSessionArb,
      (session) => {
        // Multiple calls should return consistent results
        const shouldEnd1 = shouldGameEnd(session);
        const shouldEnd2 = shouldGameEnd(session);
        const winner1 = getWinner(session);
        const winner2 = getWinner(session);

        // Property: Results should be deterministic and consistent
        expect(shouldEnd1).toBe(shouldEnd2);
        expect(winner1).toBe(winner2);

        // Property: Winner and shouldEnd should be logically consistent
        if (winner1) {
          expect(shouldEnd1).toBe(true);
        }
        if (!shouldEnd1) {
          expect(winner1).toBeNull();
        }

        return true;
      }
    ), { numRuns: 50 });
  });
});