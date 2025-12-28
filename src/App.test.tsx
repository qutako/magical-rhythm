import React from 'react';
import { render, screen } from '@testing-library/react';
import App from './App';

// Mock the API service
jest.mock('./services/api', () => ({
  apiClient: {
    callJudgeAgent: jest.fn(),
    callPlayerAgent: jest.fn(),
  },
}));

// Mock the prefetching service
jest.mock('./services/prefetchingService', () => ({
  prefetchingService: {
    prefetchSuggestions: jest.fn(),
    getCachedSuggestion: jest.fn(),
    clearCache: jest.fn(),
  },
}));

describe('App', () => {
  test('renders game setup screen with title', () => {
    render(<App />);
    const titleElement = screen.getByText(/マジカル・リズム/i);
    expect(titleElement).toBeInTheDocument();
  });

  test('renders player name input', () => {
    render(<App />);
    const nameInput = screen.getByLabelText(/Your Name/i);
    expect(nameInput).toBeInTheDocument();
  });

  test('renders player count selector', () => {
    render(<App />);
    const playerCountSelect = screen.getByLabelText(/Total Players/i);
    expect(playerCountSelect).toBeInTheDocument();
  });

  test('renders start button disabled initially', () => {
    render(<App />);
    const startButton = screen.getByRole('button', { name: /Start Game/i });
    expect(startButton).toBeInTheDocument();
    expect(startButton).toBeDisabled();
  });
});
