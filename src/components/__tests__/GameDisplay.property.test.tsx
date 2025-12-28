/**
 * Property tests for GameDisplay component
 * Feature: magical-rhythm-web, Property 13: UI State Representation
 */

import { render } from '@testing-library/react';
import * as fc from 'fast-check';
import { GameDisplay } from '../GameDisplay';
import { GameSession, Player, GameSettings, AIPersona } from '../../types/game';

// Mock the prefetching service to avoid network calls
jest.mock('../../services/prefetchingService', () => ({
  prefetchingService: {
    startPrefetching: jest.fn().mockResolvedValue(undefined),
    getPrefetchedResult: jest.fn().mockResolvedValue(null),
    clearCache: jest.fn()
  }
}));

// Mock the GameContext to provide controlled game states
const mockGameContext = {
  state: { session: null as GameSession | null, isLoading: false, error: null },
  dispatch: jest.fn(),
  startGame: jest.fn(),
  nextTurn: jest.fn(),
  eliminatePlayer: jest.fn(),
  addWord: jest.fn(),
  endGame: jest.fn(),
  resetGame: jest.fn(),
  currentPlayer: null as Player | null,
  activePlayers: [] as Player[],
  winner: null as Player | null,
  isGameActive: false,
  startPrefetching: jest.fn(),
  getPrefetchedResult: jest.fn()
};

jest.mock('../../contexts/GameContext', () => ({
  ...jest.requireActual('../../contexts/GameContext'),
  useGame: () => mockGameContext
}));

// Generators for property testing
const aiPersonaArb = fc.constantFrom('studious', 'gal', 'oldman') as fc.Arbitrary<AIPersona>;

const playerArb: fc.Arbitrary<Player> = fc.oneof(
  // Human player
  fc.record({
    id: fc.string({ minLength: 1, maxLength: 20 }),
    type: fc.constant('human' as const),
    name: fc.string({ minLength: 1, maxLength: 30 }).filter(name => name.trim().length > 0),
    isActive: fc.boolean(),
    isEliminated: fc.boolean(),
    responseTime: fc.option(fc.integer({ min: 100, max: 5000 }), { nil: undefined })
  }),
  // AI player
  fc.record({
    id: fc.string({ minLength: 1, maxLength: 20 }),
    type: fc.constant('ai' as const),
    name: fc.string({ minLength: 1, maxLength: 30 }).filter(name => name.trim().length > 0),
    persona: aiPersonaArb,
    isActive: fc.boolean(),
    isEliminated: fc.boolean(),
    responseTime: fc.option(fc.integer({ min: 100, max: 5000 }), { nil: undefined })
  })
);

const gameSettingsArb: fc.Arbitrary<GameSettings> = fc.record({
  totalPlayers: fc.integer({ min: 2, max: 4 }),
  turnTimeLimit: fc.integer({ min: 1000, max: 5000 }),
  bpm: fc.integer({ min: 60, max: 80 }),
  animationDuration: fc.integer({ min: 500, max: 1500 })
});

const gameSessionArb: fc.Arbitrary<GameSession> = fc.record({
  settings: gameSettingsArb
}).chain(({ settings }) => {
  // Generate unique player IDs to prevent React key conflicts
  return fc.array(fc.string({ minLength: 1, maxLength: 20 }), { minLength: 2, maxLength: 4 })
    .filter(ids => new Set(ids).size === ids.length) // Ensure all IDs are unique
    .chain(uniqueIds => {
      // Create players with guaranteed unique IDs
      const playersArb = fc.tuple(...uniqueIds.map(id => 
        fc.oneof(
          // Human player
          fc.record({
            id: fc.constant(id),
            type: fc.constant('human' as const),
            name: fc.string({ minLength: 1, maxLength: 30 }).filter(name => name.trim().length > 0),
            isActive: fc.boolean(),
            isEliminated: fc.boolean(),
            responseTime: fc.option(fc.integer({ min: 100, max: 5000 }), { nil: undefined })
          }),
          // AI player
          fc.record({
            id: fc.constant(id),
            type: fc.constant('ai' as const),
            name: fc.string({ minLength: 1, maxLength: 30 }).filter(name => name.trim().length > 0),
            persona: aiPersonaArb,
            isActive: fc.boolean(),
            isEliminated: fc.boolean(),
            responseTime: fc.option(fc.integer({ min: 100, max: 5000 }), { nil: undefined })
          })
        )
      ));

      return playersArb.chain(players => {
        const activePlayers = players.filter(p => !p.isEliminated);
        const currentTurnIndex = activePlayers.length > 0 
          ? fc.integer({ min: 0, max: Math.max(0, players.length - 1) })
          : fc.constant(0);
        
        return fc.record({
          id: fc.string({ minLength: 1, maxLength: 20 }),
          players: fc.constant(players),
          currentTurnIndex,
          gamePhase: fc.constantFrom('setup', 'playing', 'finished'),
          wordHistory: fc.constant([]), // Simplified for UI testing
          startTime: fc.constant(new Date()),
          settings: fc.constant(settings)
        });
      });
    });
});

describe('GameDisplay Property Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('Property 13: UI State Representation - Feature: magical-rhythm-web, Property 13: UI State Representation', () => {
    /**
     * **Validates: Requirements 8.2, 8.3**
     * 
     * For any game state, the user interface should accurately display:
     * - Current turn and active players (Requirement 8.2)
     * - Game state clearly including eliminated players (Requirement 8.3)
     */
    fc.assert(fc.property(
      gameSessionArb,
      (session) => {
        // Set up the mock context with the generated session
        const activePlayers = session.players.filter(p => !p.isEliminated);
        const currentPlayer = session.players[session.currentTurnIndex] || null;
        const winner = session.gamePhase === 'finished' && activePlayers.length === 1 
          ? activePlayers[0] 
          : null;

        mockGameContext.state = { session, isLoading: false, error: null };
        mockGameContext.currentPlayer = currentPlayer;
        mockGameContext.activePlayers = activePlayers;
        mockGameContext.winner = winner;
        mockGameContext.isGameActive = session.gamePhase === 'playing';

        // Render the component
        const { container } = render(<GameDisplay />);

        // Property 1: Component should render without errors
        expect(container).toBeInTheDocument();

        // Property 2: Game phase should be represented
        if (session.gamePhase === 'finished' && winner) {
          expect(container.querySelector('.game-status.finished')).toBeInTheDocument();
        } else if (session.gamePhase === 'playing') {
          expect(container.querySelector('.game-status.playing')).toBeInTheDocument();
        } else if (session.gamePhase === 'setup') {
          expect(container.querySelector('.game-status.setup')).toBeInTheDocument();
        }

        // Property 3: Players section should exist
        expect(container.querySelector('.players-section')).toBeInTheDocument();
        expect(container.querySelector('.players-grid')).toBeInTheDocument();

        // Property 4: All players should be represented in the DOM
        const playerElements = container.querySelectorAll('.player-status');
        expect(playerElements).toHaveLength(session.players.length);

        // Property 5: Eliminated players should have elimination indicator
        const eliminatedPlayers = session.players.filter(p => p.isEliminated);
        const eliminationIndicators = container.querySelectorAll('.elimination-indicator');
        expect(eliminationIndicators).toHaveLength(eliminatedPlayers.length);

        // Property 6: Current player should be highlighted when game is playing
        if (currentPlayer && session.gamePhase === 'playing') {
          const currentPlayerElements = container.querySelectorAll('.current-player');
          expect(currentPlayerElements.length).toBeGreaterThan(0);
        }

        // Property 7: Player types should be correctly indicated
        const humanPlayers = session.players.filter(p => p.type === 'human');
        const aiPlayers = session.players.filter(p => p.type === 'ai');
        
        const humanPlayerElements = container.querySelectorAll('.human-player');
        const aiPlayerElements = container.querySelectorAll('.ai-player');
        
        expect(humanPlayerElements).toHaveLength(humanPlayers.length);
        expect(aiPlayerElements).toHaveLength(aiPlayers.length);

        // Property 8: Word history section should exist
        expect(container.querySelector('.word-history')).toBeInTheDocument();

        return true;
      }
    ), { numRuns: 100 });
  });

  test('Property 13b: No Active Game State Representation', () => {
    /**
     * **Validates: Requirements 8.2, 8.3**
     * 
     * When there is no active game, the UI should clearly indicate this state
     */
    fc.assert(fc.property(
      fc.constant(null), // No session
      (session) => {
        // Set up the mock context with no session
        mockGameContext.state = { session, isLoading: false, error: null };
        mockGameContext.currentPlayer = null;
        mockGameContext.activePlayers = [];
        mockGameContext.winner = null;
        mockGameContext.isGameActive = false;

        // Render the component
        const { container } = render(<GameDisplay />);
        const html = container.innerHTML;

        // Property: UI should clearly indicate no active game
        expect(html).toContain('No Active Game');
        expect(html).toContain('Start a new game to begin playing!');

        return true;
      }
    ), { numRuns: 10 });
  });
});