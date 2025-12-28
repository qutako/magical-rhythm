/**
 * Unit tests for GameDisplay component
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import { GameDisplay } from '../GameDisplay';
import { GameProvider } from '../../contexts/GameContext';

// Mock the prefetching service to avoid network calls
jest.mock('../../services/prefetchingService', () => ({
  prefetchingService: {
    startPrefetching: jest.fn().mockResolvedValue(undefined),
    getPrefetchedResult: jest.fn().mockResolvedValue(null),
    clearCache: jest.fn()
  }
}));

function TestWrapper({ children }: { children: React.ReactNode }) {
  return (
    <GameProvider>
      {children}
    </GameProvider>
  );
}

describe('GameDisplay Unit Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('renders without crashing', () => {
    render(
      <TestWrapper>
        <GameDisplay />
      </TestWrapper>
    );
    
    expect(screen.getByText('No Active Game')).toBeInTheDocument();
    expect(screen.getByText('Start a new game to begin playing!')).toBeInTheDocument();
  });

  test('renders with custom className', () => {
    const { container } = render(
      <TestWrapper>
        <GameDisplay className="custom-class" />
      </TestWrapper>
    );
    
    expect(container.firstChild).toHaveClass('game-display');
    expect(container.firstChild).toHaveClass('custom-class');
  });

  test('renders without className', () => {
    const { container } = render(
      <TestWrapper>
        <GameDisplay />
      </TestWrapper>
    );
    
    expect(container.firstChild).toHaveClass('game-display');
  });
});