// Property-based tests for game validation
import * as fc from 'fast-check';
import { 
  validateGameSetup, 
  validateGameSettings, 
  createAIPlayers,
  createGameSession,
  createPlayer,
  createDefaultGameSettings
} from '../index';
import { Player, GameSettings } from '../../types/game';

describe('Property Tests - Game Validation', () => {
  /**
   * Property 1: Game Setup Validation
   * For any game setup request with player count between 2-4, 
   * the total number of players (human + AI) should equal the requested count, 
   * and all players should have valid assignments.
   * Validates: Requirements 1.1, 1.2
   */
  test('Feature: magical-rhythm-web, Property 1: Game Setup Validation', () => {
    fc.assert(
      fc.property(
        // Generate valid player count (2-4)
        fc.integer({ min: 2, max: 4 }),
        // Generate human player count (0 to totalPlayers)
        fc.integer({ min: 0, max: 4 }),
        // Generate human player data
        fc.array(
          fc.record({
            id: fc.string({ minLength: 1, maxLength: 20 }),
            name: fc.string({ minLength: 1, maxLength: 30 }),
            type: fc.constant('human' as const),
            isActive: fc.constant(true),
            isEliminated: fc.constant(false)
          }),
          { minLength: 0, maxLength: 4 }
        ),
        (totalPlayers, humanPlayerCount, humanPlayerData) => {
          // Ensure human player count doesn't exceed total and matches data length
          const actualHumanCount = Math.min(humanPlayerCount, totalPlayers, humanPlayerData.length);
          const humanPlayers: Player[] = humanPlayerData.slice(0, actualHumanCount);

          try {
            // Create game session with these parameters
            const settings = createDefaultGameSettings(totalPlayers);
            const session = createGameSession(humanPlayers, settings);

            // Property assertions
            // 1. Total player count should equal requested count
            expect(session.players.length).toBe(totalPlayers);

            // 2. Human players should be preserved correctly
            const sessionHumanPlayers = session.players.filter(p => p.type === 'human');
            expect(sessionHumanPlayers.length).toBe(humanPlayers.length);

            // 3. AI players should fill remaining slots
            const sessionAIPlayers = session.players.filter(p => p.type === 'ai');
            expect(sessionAIPlayers.length).toBe(totalPlayers - humanPlayers.length);

            // 4. All players should have valid assignments
            session.players.forEach(player => {
              expect(player.id).toBeTruthy();
              expect(player.name).toBeTruthy();
              expect(['human', 'ai']).toContain(player.type);
              expect(player.isActive).toBe(true);
              expect(player.isEliminated).toBe(false);
              
              if (player.type === 'ai') {
                expect(['studious', 'gal', 'oldman']).toContain(player.persona);
              }
            });

            // 5. Session should be in setup phase
            expect(session.gamePhase).toBe('setup');

          } catch (error) {
            // If creation fails, it should be due to invalid input
            const validation = validateGameSetup(totalPlayers, humanPlayers);
            expect(validation.isValid).toBe(false);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property test for game settings validation
   */
  test('Feature: magical-rhythm-web, Property 1a: Game Settings Validation', () => {
    fc.assert(
      fc.property(
        fc.record({
          totalPlayers: fc.integer({ min: 1, max: 6 }),
          turnTimeLimit: fc.integer({ min: 500, max: 10000 }),
          animationSpeed: fc.integer({ min: 200, max: 3000 }),
          enablePrefetching: fc.boolean(),
          maxRetries: fc.integer({ min: 0, max: 15 })
        }),
        (settings: GameSettings) => {
          const validation = validateGameSettings(settings);
          
          // Valid settings should pass validation
          const bpm = Math.round(60000 / settings.animationSpeed);
          const isValidRange = 
            settings.totalPlayers >= 2 && settings.totalPlayers <= 4 &&
            bpm >= 60 && bpm <= 80 &&
            settings.turnTimeLimit >= 1000 && settings.turnTimeLimit <= 5000 &&
            settings.enablePrefetching !== undefined &&
            settings.maxRetries >= 1 && settings.maxRetries <= 10;

          if (isValidRange) {
            expect(validation.isValid).toBe(true);
            expect(validation.error).toBeUndefined();
          } else {
            expect(validation.isValid).toBe(false);
            expect(validation.error).toBeTruthy();
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property test for AI player creation
   */
  test('Feature: magical-rhythm-web, Property 1b: AI Player Creation', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 4 }), // human player count
        fc.integer({ min: 2, max: 4 }), // total player count
        (humanCount, totalCount) => {
          // Skip invalid combinations
          if (humanCount > totalCount) return;

          const aiPlayers = createAIPlayers(humanCount, totalCount);
          const expectedAICount = totalCount - humanCount;

          // Property assertions
          expect(aiPlayers.length).toBe(expectedAICount);

          aiPlayers.forEach(player => {
            expect(player.type).toBe('ai');
            expect(player.id).toBeTruthy();
            expect(player.name).toBeTruthy();
            expect(['studious', 'gal', 'oldman']).toContain(player.persona);
            expect(player.isActive).toBe(true);
            expect(player.isEliminated).toBe(false);
          });

          // Each persona should be used if we have enough AI players
          if (expectedAICount >= 3) {
            const personas = aiPlayers.map(p => p.persona);
            expect(personas).toContain('studious');
            expect(personas).toContain('gal');
            expect(personas).toContain('oldman');
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});