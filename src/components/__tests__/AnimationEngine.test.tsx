import React from 'react';
import { render, screen } from '@testing-library/react';
import { AnimationEngine } from '../AnimationEngine';

describe('AnimationEngine - Basic Tests', () => {
  test('renders without crashing', () => {
    render(
      <AnimationEngine
        previousWord="りんご"
        currentWord="みかん"
        bpm={70}
        isPlaying={false}
      />
    );
    
    const animationText = screen.getByTestId('animation-text');
    expect(animationText).toBeInTheDocument();
    expect(animationText.getAttribute('data-is-animating')).toBe('false');
    expect(animationText.textContent).toBe('');
  });

  test('starts animation when isPlaying is true', () => {
    const { rerender } = render(
      <AnimationEngine
        previousWord="りんご"
        currentWord="みかん"
        bpm={70}
        isPlaying={false}
      />
    );

    let animationText = screen.getByTestId('animation-text');
    expect(animationText.getAttribute('data-is-animating')).toBe('false');

    rerender(
      <AnimationEngine
        previousWord="りんご"
        currentWord="みかん"
        bpm={70}
        isPlaying={true}
      />
    );

    animationText = screen.getByTestId('animation-text');
    expect(animationText.getAttribute('data-is-animating')).toBe('true');
  });
});