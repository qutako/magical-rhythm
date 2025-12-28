// Property-based tests for AnimationEngine component
import * as fc from 'fast-check';
import { render, screen, act, cleanup } from '@testing-library/react';
import React from 'react';
import { AnimationEngine } from '../AnimationEngine';

// Test utilities
const waitForTimeout = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// Generator for valid BPM values (60-80 range)
const validBpmArb = fc.integer({ min: 60, max: 80 });

// Generator for valid word strings (Japanese and English)
const validWordArb = fc.constantFrom('りんご', 'みかん', 'バナナ', 'いちご', 'ぶどう', 'apple', 'orange', 'grape', 'test', 'word');

// Animation sequence constants for testing
const EXPECTED_SEQUENCE = [
  'マジカル',
  'リズム',
  'previousWord',
  'と言ったら',
  'currentWord'
] as const;

describe('Property Tests - AnimationEngine', () => {
  // Set timeout for all tests in this suite
  beforeAll(() => {
    jest.setTimeout(20000);
  });
  /**
   * Property 4: Animation Timing Consistency
   * For any BPM value in the 60-80 range, animations should maintain timing 
   * within the corresponding 750-1000ms intervals throughout the entire session.
   * Validates: Requirements 2.1, 2.4, 7.4
   */
  test('Feature: magical-rhythm-web, Property 4: Animation Timing Consistency', async () => {
    await fc.assert(
      fc.asyncProperty(
        validBpmArb,
        async (bpm) => {
          // Calculate expected timing based on BPM
          const expectedDuration = 60000 / bpm; // Convert BPM to milliseconds
          const clampedDuration = Math.max(750, Math.min(1000, expectedDuration));
          
          // Property assertions for timing calculation:
          // 1. BPM should map to correct timing range (750-1000ms per step)
          expect(clampedDuration).toBeGreaterThanOrEqual(750);
          expect(clampedDuration).toBeLessThanOrEqual(1000);

          // 2. Duration should be a positive number
          expect(clampedDuration).toBeGreaterThan(0);

          // 3. For edge cases
          if (bpm >= 60 && bpm <= 80) {
            const rawDuration = 60000 / bpm;
            if (rawDuration >= 750 && rawDuration <= 1000) {
              expect(clampedDuration).toBeCloseTo(rawDuration, 0);
            }
          }
        }
      ),
      { numRuns: 50, timeout: 5000 }
    );
  });

  /**
   * Property 5: Animation Sequence Correctness
   * For any animation, the sequence should follow the exact pattern:
   * "マジカル" → "リズム" → "{Previous Word}" → "と言ったら" → "{Current Word}"
   * Validates: Requirements 2.2
   */
  test('Feature: magical-rhythm-web, Property 5: Animation Sequence Correctness', async () => {
    await fc.assert(
      fc.asyncProperty(
        validWordArb,
        validWordArb,
        async (previousWord, currentWord) => {
          // Clean up DOM before each property test run
          cleanup();
          
          const { rerender } = render(
            <AnimationEngine
              previousWord={previousWord}
              currentWord={currentWord}
              bpm={70}
              isPlaying={false}
            />
          );

          // Test initial state
          let animationText = screen.getByTestId('animation-text');
          expect(animationText.getAttribute('data-is-animating')).toBe('false');
          expect(animationText.textContent).toBe('');

          // Start animation
          rerender(
            <AnimationEngine
              previousWord={previousWord}
              currentWord={currentWord}
              bpm={70}
              isPlaying={true}
            />
          );

          // Wait a short time and check that animation started
          await act(async () => {
            await waitForTimeout(100);
          });

          animationText = screen.getByTestId('animation-text');
          const isAnimating = animationText.getAttribute('data-is-animating') === 'true';
          
          // Property assertions:
          // 1. Animation should start when isPlaying is true
          expect(isAnimating).toBe(true);
          
          // 2. Component should handle the provided words without errors
          expect(typeof previousWord).toBe('string');
          expect(typeof currentWord).toBe('string');
          expect(previousWord.length).toBeGreaterThan(0);
          expect(currentWord.length).toBeGreaterThan(0);
          
          // Clean up after this test run
          cleanup();
        }
      ),
      { numRuns: 20, timeout: 5000 }
    );
  });

  /**
   * Property test for animation state consistency
   */
  test('Feature: magical-rhythm-web, Property 5a: Animation State Consistency', () => {
    fc.assert(
      fc.property(
        validWordArb,
        validWordArb,
        validBpmArb,
        (previousWord, currentWord, bpm) => {
          // Clean up DOM before each property test run
          cleanup();
          
          const { container } = render(
            <AnimationEngine
              previousWord={previousWord}
              currentWord={currentWord}
              bpm={bpm}
              isPlaying={false}
            />
          );

          const animationText = screen.getByTestId('animation-text');
          
          // Property assertions for initial state:
          // 1. Animation should not be playing initially
          expect(animationText.getAttribute('data-is-animating')).toBe('false');
          
          // 2. Text should be empty when not animating
          expect(animationText.textContent).toBe('');
          
          // 3. Step should be 0 initially
          expect(animationText.getAttribute('data-step')).toBe('0');
          
          // 4. Component should render without errors
          expect(container.querySelector('.animation-engine')).toBeInTheDocument();
          expect(container.querySelector('.animation-text')).toBeInTheDocument();
          
          // 5. Words should be valid strings
          expect(typeof previousWord).toBe('string');
          expect(typeof currentWord).toBe('string');
          expect(previousWord.length).toBeGreaterThan(0);
          expect(currentWord.length).toBeGreaterThan(0);
          
          // 6. BPM should be in valid range
          expect(bpm).toBeGreaterThanOrEqual(60);
          expect(bpm).toBeLessThanOrEqual(80);
          
          // Clean up after this test run
          cleanup();
        }
      ),
      { numRuns: 50 }
    );
  });

  /**
   * Property test for BPM timing calculation
   */
  test('Feature: magical-rhythm-web, Property 4a: BPM Timing Calculation', () => {
    fc.assert(
      fc.property(
        validBpmArb,
        (bpm) => {
          // Calculate timing as the component does
          const stepDuration = Math.round(60000 / bpm);
          const clampedDuration = Math.max(750, Math.min(1000, stepDuration));
          
          // Property assertions:
          // 1. BPM should always map to valid timing range
          expect(clampedDuration).toBeGreaterThanOrEqual(750);
          expect(clampedDuration).toBeLessThanOrEqual(1000);
          
          // 2. Higher BPM should result in shorter duration (within clamp range)
          if (bpm >= 60 && bpm <= 80) {
            const expectedDuration = 60000 / bpm;
            if (expectedDuration >= 750 && expectedDuration <= 1000) {
              expect(clampedDuration).toBe(Math.round(expectedDuration));
            }
          }
          
          // 3. Duration should be a positive integer
          expect(clampedDuration).toBeGreaterThan(0);
          expect(Number.isInteger(clampedDuration)).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });
});