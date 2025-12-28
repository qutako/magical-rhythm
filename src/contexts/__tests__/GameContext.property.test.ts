// Property-based tests for game state management
import * as fc from 'fast-check';
import { GameState, GameAction, Player, GameSession } from '../../types/game';
import { 
  createGameSession, 
  createPlayer, 
  createDefaultGameSettings,
  getActivePlayers
} from '../../utils/gameModels';

// Generator for valid player data
const validPlayerDataArb = fc.record({
  id: fc.string({ minLength: 1, maxLength: 10 }).filter(s => s.trim().length > 0),
  name: fc.string({ minLength: 1, maxLength: 20 }).filter(s => s.trim().length > 0)
});

// Mock reducer for testing (simplified version of the actual reducer)
function mockGameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'START_GAME': {
      const { players, settings } = action.payload;
      const session: GameSession = {
        id: `test-${Date.now()}`,
        players,
        currentTurnIndex: 0,
        gamePhase: 'playing',
        wordHistory: [],
        startTime: new Date(),
        settings
      };
      return { ...state, session, error: null };
    }

    case 'ELIMINATE_PLAYER': {
      if (!state.session) return state;
      
      const { playerId } = action.payload;
      const updatedPlayers = state.session.players.map(player =>
        player.id === playerId
          ? { ...player, isEliminated: true, isActive: false }
          : player
      );

      let updatedSession = {
        ...state.session,
        players: updatedPlayers
      };

      // If the current player was eliminated, advance to next active player
      const currentPlayer = state.session.players[state.session.currentTurnIndex];
      if (currentPlayer.id === playerId) {
        const activePlayers = updatedPlayers.filter(p => p.isActive && !p.isEliminated);
        if (activePlayers.length >= 2) {
          // Find next active player
          let nextIndex = (state.session.currentTurnIndex + 1) % updatedPlayers.length;
          let attempts = 0;
          
          while (attempts < updatedPlayers.length) {
            const nextPlayer = updatedPlayers[nextIndex];
            if (nextPlayer.isActive && !nextPlayer.isEliminated) {
              updatedSession = {
                ...updatedSession,
                currentTurnIndex: nextIndex
              };
              break;
            }
            nextIndex = (nextIndex + 1) % updatedPlayers.length;
            attempts++;
          }
        }
      }

      return {
        ...state,
        session: updatedSession
      };
    }

    case 'NEXT_TURN': {
      if (!state.session) return state;
      
      const activePlayers = state.session.players.filter(p => p.isActive && !p.isEliminated);
      if (activePlayers.length < 2) return state;

      // Find next active player
      let nextIndex = (state.session.currentTurnIndex + 1) % state.session.players.length;
      let attempts = 0;
      
      while (attempts < state.session.players.length) {
        const nextPlayer = state.session.players[nextIndex];
        if (nextPlayer.isActive && !nextPlayer.isEliminated) {
          return {
            ...state,
            session: { ...state.session, currentTurnIndex: nextIndex }
          };
        }
        nextIndex = (nextIndex + 1) % state.session.players.length;
        attempts++;
      }

      return state;
    }

    default:
      return state;
  }
}

describe('Property Tests - Game State Management', () => {
  /**
   * Property 2: Turn Order Consistency
   * For any game session, the turn order should include all active players exactly once,
   * and turns should cycle through players in the established order.
   * Validates: Requirements 1.3, 6.1
   */
  test('Feature: magical-rhythm-web, Property 2: Turn Order Consistency', () => {
    fc.assert(
      fc.property(
        // Generate 2-4 players
        fc.integer({ min: 2, max: 4 }),
        fc.array(validPlayerDataArb, { minLength: 1, maxLength: 2 }),
        (totalPlayers, humanPlayerData) => {
          // Create players
          const humanPlayers = humanPlayerData.map(data => 
            createPlayer(data.id.trim(), data.name.trim(), 'human')
          );
          
          const settings = createDefaultGameSettings(totalPlayers);
          const session = createGameSession(humanPlayers, settings);
          
          // Initialize state
          let state: GameState = {
            session: null,
            isLoading: false,
            error: null
          };

          // Start game
          state = mockGameReducer(state, {
            type: 'START_GAME',
            payload: { players: session.players, settings }
          });

          if (!state.session) return;

          const originalPlayers = [...state.session.players];
          const activePlayers = getActivePlayers(state.session);
          
          // Property: Turn order should cycle through all active players
          const visitedPlayers = new Set<string>();
          let currentState = state;
          let cycles = 0;
          const maxCycles = activePlayers.length * 2; // Allow 2 full cycles

          while (cycles < maxCycles && currentState.session) {
            const currentPlayer = currentState.session.players[currentState.session.currentTurnIndex];
            
            // Current player should be active and not eliminated
            expect(currentPlayer.isActive).toBe(true);
            expect(currentPlayer.isEliminated).toBe(false);
            
            visitedPlayers.add(currentPlayer.id);
            
            // Advance turn
            currentState = mockGameReducer(currentState, { type: 'NEXT_TURN' });
            
            // If we've visited all active players, we completed a cycle
            if (visitedPlayers.size === activePlayers.length) {
              visitedPlayers.clear();
              cycles++;
            }
          }

          // Property: All active players should be included in turn order
          expect(cycles).toBeGreaterThan(0);
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property 3: Player List Invariant
   * For any game state change, the active player list should accurately reflect non-eliminated players,
   * and eliminated players should be excluded from future turns.
   * Validates: Requirements 1.4, 6.2, 6.3
   */
  test('Feature: magical-rhythm-web, Property 3: Player List Invariant', () => {
    fc.assert(
      fc.property(
        // Generate initial game setup
        fc.integer({ min: 3, max: 4 }), // Need at least 3 to test elimination
        fc.array(validPlayerDataArb, { minLength: 1, maxLength: 2 }),
        // Generate elimination sequence
        fc.array(fc.integer({ min: 0, max: 3 }), { minLength: 0, maxLength: 2 }),
        (totalPlayers, humanPlayerData, eliminationIndices) => {
          // Create game session
          const humanPlayers = humanPlayerData.map(data => 
            createPlayer(data.id.trim(), data.name.trim(), 'human')
          );
          
          const settings = createDefaultGameSettings(totalPlayers);
          const session = createGameSession(humanPlayers, settings);
          
          // Initialize state
          let state: GameState = {
            session: null,
            isLoading: false,
            error: null
          };

          // Start game
          state = mockGameReducer(state, {
            type: 'START_GAME',
            payload: { players: session.players, settings }
          });

          if (!state.session) return;

          const originalPlayerCount = state.session.players.length;
          let eliminatedCount = 0;

          // Apply eliminations
          for (const index of eliminationIndices) {
            if (!state.session) break;
            
            const validIndex = index % state.session.players.length;
            const playerToEliminate = state.session.players[validIndex];
            
            // Skip if already eliminated
            if (playerToEliminate.isEliminated) continue;
            
            // Eliminate player
            state = mockGameReducer(state, {
              type: 'ELIMINATE_PLAYER',
              payload: { playerId: playerToEliminate.id }
            });

            if (!state.session) break;
            eliminatedCount++;

            // Property assertions after each elimination
            const currentActivePlayers = getActivePlayers(state.session);
            const eliminatedPlayers = state.session.players.filter(p => p.isEliminated);

            // 1. Total players should remain constant
            expect(state.session.players.length).toBe(originalPlayerCount);

            // 2. Active + eliminated should equal total
            expect(currentActivePlayers.length + eliminatedPlayers.length).toBe(originalPlayerCount);

            // 3. Eliminated players should not be active
            eliminatedPlayers.forEach(player => {
              expect(player.isActive).toBe(false);
              expect(player.isEliminated).toBe(true);
            });

            // 4. Active players should not be eliminated
            currentActivePlayers.forEach(player => {
              expect(player.isActive).toBe(true);
              expect(player.isEliminated).toBe(false);
            });

            // 5. Current turn player should be active (if game continues)
            if (currentActivePlayers.length > 1) {
              const currentPlayer = state.session.players[state.session.currentTurnIndex];
              expect(currentPlayer.isActive).toBe(true);
              expect(currentPlayer.isEliminated).toBe(false);
            }

            // Stop if only one player remains
            if (currentActivePlayers.length <= 1) break;
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property test for game state consistency
   */
  test('Feature: magical-rhythm-web, Property 3a: Game State Consistency', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 4 }),
        fc.array(validPlayerDataArb, { minLength: 1, maxLength: 2 }),
        (totalPlayers, humanPlayerData) => {
          const humanPlayers = humanPlayerData.map(data => 
            createPlayer(data.id.trim(), data.name.trim(), 'human')
          );
          
          const settings = createDefaultGameSettings(totalPlayers);
          const session = createGameSession(humanPlayers, settings);
          
          // Property assertions for initial session
          expect(session.players.length).toBe(totalPlayers);
          expect(session.gamePhase).toBe('setup');
          expect(session.currentTurnIndex).toBe(0);
          expect(session.wordHistory).toEqual([]);
          
          // All players should be active initially
          session.players.forEach(player => {
            expect(player.isActive).toBe(true);
            expect(player.isEliminated).toBe(false);
            expect(player.id).toBeTruthy();
            expect(player.name).toBeTruthy();
          });

          // Should have correct mix of human and AI players
          const humanCount = session.players.filter(p => p.type === 'human').length;
          const aiCount = session.players.filter(p => p.type === 'ai').length;
          expect(humanCount + aiCount).toBe(totalPlayers);
          expect(humanCount).toBe(humanPlayers.length);
        }
      ),
      { numRuns: 100 }
    );
  });
});