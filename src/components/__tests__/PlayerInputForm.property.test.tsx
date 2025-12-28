import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { act } from 'react';
import * as fc from 'fast-check';
import { PlayerInputForm } from '../PlayerInputForm';
import { GameProvider } from '../../contexts/GameContext';
import { Player, GameSettings } from '../../types/game';

// Mock game context for testing
const mockGameContext = {
  startGame: jest.fn(),
  nextTurn: jest.fn(),
  eliminatePlayer: jest.fn(),
  addWord: jest.fn(),
  endGame: jest.fn(),
  resetGame: jest.fn(),
  state: {
    session: null,
    isLoading: false,
    error: null
  },
  dispatch: jest.fn(),
  currentPlayer: null as Player | null,
  activePlayers: [] as Player[],
  winner: null as Player | null,
  isGameActive: false,
  handleTimeoutError: jest.fn(),
  clearError: jest.fn()
};

// Mock useGame hook
jest.mock('../../contexts/GameContext', () => ({
  ...jest.requireActual('../../contexts/GameContext'),
  useGame: () => mockGameContext
}));

describe('PlayerInputForm Property Tests', () => {
  const defaultProps = {
    onSubmitWord: jest.fn(),
    turnTimeLimit: 2000
  };

  beforeEach(() => {
    jest.clearAllMocks();
    // Reset mock context
    mockGameContext.currentPlayer = null;
    mockGameContext.isGameActive = false;
  });

  /**
   * Property 6: Input Form State Management
   * For any game state, the input form should be active if and only if it is a human player's turn.
   * Validates: Requirements 3.1, 3.2
   */
  test('Property 6: Input Form State Management - Feature: magical-rhythm-web, Property 6: Input form should be active if and only if it is a human player\'s turn', () => {
    fc.assert(
      fc.property(
        // Generate arbitrary game states
        fc.record({
          isGameActive: fc.boolean(),
          currentPlayerType: fc.oneof(fc.constant('human'), fc.constant('ai'), fc.constant(null)),
          isEliminated: fc.boolean(),
          playerId: fc.oneof(
            fc.string({ minLength: 1, maxLength: 10 }).filter(s => /^[a-zA-Z0-9]+$/.test(s)), // alphanumeric only
            fc.constant('player1'), // fallback valid ID
            fc.constant('user123')  // fallback valid ID
          )
        }),
        (gameState) => {
          // Reset mock context completely
          mockGameContext.isGameActive = false;
          mockGameContext.currentPlayer = null;
          
          // Set up mock context based on generated state
          mockGameContext.isGameActive = gameState.isGameActive;
          
          if (gameState.currentPlayerType) {
            mockGameContext.currentPlayer = {
              id: gameState.playerId,
              type: gameState.currentPlayerType as 'human' | 'ai',
              name: `Player ${gameState.playerId}`,
              isActive: !gameState.isEliminated,
              isEliminated: gameState.isEliminated
            };
          } else {
            mockGameContext.currentPlayer = null;
          }

          const { container, unmount } = render(<PlayerInputForm {...defaultProps} />);
          
          // Expected active state: game is active AND current player is human AND not eliminated AND has valid ID
          const expectedActive = gameState.isGameActive && 
                                gameState.currentPlayerType === 'human' && 
                                !gameState.isEliminated &&
                                gameState.playerId &&
                                gameState.playerId.trim().length > 0;

          const formElement = container.querySelector('.player-input-form');
          const inputElement = screen.getByRole('textbox') as HTMLInputElement;

          try {
            if (expectedActive) {
              // Form should be active
              expect(formElement).toHaveClass('active');
              expect(formElement).not.toHaveClass('disabled');
              expect(inputElement.disabled).toBe(false);
              expect(inputElement.placeholder).toBe('Enter your word...');
            } else {
              // Form should be disabled
              expect(formElement).toHaveClass('disabled');
              expect(formElement).not.toHaveClass('active');
              expect(inputElement.disabled).toBe(true);
              expect(inputElement.placeholder).toBe('Wait for your turn...');
            }
          } finally {
            unmount();
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property 7: Input Processing Correctness
   * For any valid word input submitted within the time limit, the system should process the word and advance to the next turn.
   * Validates: Requirements 3.3
   */
  test('Property 7: Input Processing Correctness - Feature: magical-rhythm-web, Property 7: Valid word input should be processed correctly', () => {
    fc.assert(
      fc.property(
        // Generate valid words (non-empty, reasonable length, valid characters)
        fc.oneof(
          fc.string({ minLength: 1, maxLength: 50 }).filter(s => /^[a-zA-Z0-9\s]+$/.test(s.trim()) && s.trim().length > 0),
          fc.constant('apple'), // fallback valid words
          fc.constant('banana'),
          fc.constant('cat'),
          fc.constant('0'), // single digit should be valid
          fc.constant('123')
        ),
        (inputWord) => {
          // Clear all mocks before each test
          jest.clearAllMocks();
          
          // Set up active human player with valid ID
          mockGameContext.isGameActive = true;
          mockGameContext.currentPlayer = {
            id: 'human1',
            type: 'human',
            name: 'Human Player',
            isActive: true,
            isEliminated: false
          };

          const mockOnSubmitWord = jest.fn();
          
          const { unmount } = render(<PlayerInputForm {...defaultProps} onSubmitWord={mockOnSubmitWord} />);
          
          const inputElement = screen.getByRole('textbox') as HTMLInputElement;
          const submitButton = screen.getByRole('button');

          // Debug: Check if form is active
          const formElement = screen.getByRole('textbox').closest('form');
          const isFormActive = formElement?.classList.contains('active');
          
          // Input should be enabled for human player
          expect(inputElement.disabled).toBe(false);

          // Enter the word
          fireEvent.change(inputElement, { target: { value: inputWord } });
          expect(inputElement.value).toBe(inputWord);

          // Submit should be enabled for non-empty input
          expect(submitButton.disabled).toBe(false);

          // Submit the form using the most reliable method
          const form = inputElement.closest('form');
          expect(form).not.toBeNull();
          
          if (form) {
            // Use fireEvent.submit which should trigger the onSubmit handler
            fireEvent.submit(form);
          }

          // Debug: If the test fails, log the state
          if (mockOnSubmitWord.mock.calls.length === 0) {
            console.log('Test failed for input:', inputWord);
            console.log('Form active class:', isFormActive);
            console.log('Input disabled:', inputElement.disabled);
            console.log('Submit disabled:', submitButton.disabled);
            console.log('Mock context isGameActive:', mockGameContext.isGameActive);
            console.log('Mock context currentPlayer:', mockGameContext.currentPlayer);
          }

          // onSubmitWord should be called with trimmed input
          expect(mockOnSubmitWord).toHaveBeenCalledTimes(1);
          expect(mockOnSubmitWord).toHaveBeenCalledWith(inputWord.trim());
          
          unmount();
        }
      ),
      { numRuns: 100 }
    );
  });

  // Additional property test for input validation
  test('Property 7b: Invalid input should be rejected - Feature: magical-rhythm-web, Property 7: Input validation should reject invalid inputs', () => {
    fc.assert(
      fc.property(
        // Generate invalid inputs
        fc.oneof(
          fc.constant(''), // empty string
          fc.constant('   '), // whitespace only
          fc.string({ minLength: 51, maxLength: 100 }), // too long
          fc.string().filter(s => s.length > 0 && !/^[\p{L}\p{N}\s]+$/u.test(s)) // contains special characters
        ),
        (invalidInput) => {
          // Set up active human player with valid ID
          mockGameContext.isGameActive = true;
          mockGameContext.currentPlayer = {
            id: 'human1',
            type: 'human',
            name: 'Human Player',
            isActive: true,
            isEliminated: false
          };

          const mockOnSubmitWord = jest.fn();
          
          const { unmount } = render(<PlayerInputForm {...defaultProps} onSubmitWord={mockOnSubmitWord} />);
          
          const inputElement = screen.getByRole('textbox') as HTMLInputElement;
          const submitButton = screen.getByRole('button');

          // Enter invalid input
          fireEvent.change(inputElement, { target: { value: invalidInput } });

          // Try to submit
          fireEvent.click(submitButton);

          // onSubmitWord should not be called for invalid input
          expect(mockOnSubmitWord).not.toHaveBeenCalled();
          
          unmount();
        }
      ),
      { numRuns: 100 }
    );
  });
});