import React, { useState, useEffect, useCallback } from 'react';
import './AnimationEngine.css';

export interface AnimationEngineProps {
  previousWord?: string;
  currentWord?: string;
  bpm?: number; // 60-80 BPM range
  isPlaying?: boolean;
  onAnimationComplete?: () => void;
}

export interface AnimationState {
  currentStep: number;
  isAnimating: boolean;
}

const ANIMATION_STEPS = [
  'マジカル',
  'リズム',
  'previousWord',
  'と言ったら',
  'currentWord'
] as const;

export const AnimationEngine: React.FC<AnimationEngineProps> = ({
  previousWord = '',
  currentWord = '',
  bpm = 70, // Default to middle of 60-80 range
  isPlaying = false,
  onAnimationComplete
}) => {
  const [animationState, setAnimationState] = useState<AnimationState>({
    currentStep: 0,
    isAnimating: false
  });

  // Calculate timing based on BPM (60-80 range maps to 750-1000ms)
  const stepDuration = Math.round(60000 / bpm); // Convert BPM to milliseconds per beat
  
  // Ensure timing stays within 750-1000ms range
  const clampedDuration = Math.max(750, Math.min(1000, stepDuration));

  const resetAnimation = useCallback(() => {
    setAnimationState({
      currentStep: 0,
      isAnimating: false
    });
  }, []);

  const startAnimation = useCallback(() => {
    if (!isPlaying) return;
    
    setAnimationState({
      currentStep: 0,
      isAnimating: true
    });
  }, [isPlaying]);

  // Handle animation progression
  useEffect(() => {
    if (!animationState.isAnimating || !isPlaying) return;

    const timer = setTimeout(() => {
      const nextStep = animationState.currentStep + 1;
      
      if (nextStep >= ANIMATION_STEPS.length) {
        // Animation complete
        setAnimationState({
          currentStep: 0,
          isAnimating: false
        });
        onAnimationComplete?.();
      } else {
        setAnimationState(prev => ({
          ...prev,
          currentStep: nextStep
        }));
      }
    }, clampedDuration);

    return () => clearTimeout(timer);
  }, [animationState.currentStep, animationState.isAnimating, isPlaying, clampedDuration, onAnimationComplete]);

  // Start animation when isPlaying becomes true
  useEffect(() => {
    if (isPlaying && !animationState.isAnimating) {
      startAnimation();
    } else if (!isPlaying) {
      resetAnimation();
    }
  }, [isPlaying, animationState.isAnimating, startAnimation, resetAnimation]);

  const getCurrentText = (): string => {
    if (!animationState.isAnimating) return '';
    
    const step = ANIMATION_STEPS[animationState.currentStep];
    
    switch (step) {
      case 'マジカル':
        return 'マジカル';
      case 'リズム':
        return 'リズム';
      case 'previousWord':
        return previousWord || '';
      case 'と言ったら':
        return 'と言ったら';
      case 'currentWord':
        return currentWord || '';
      default:
        return '';
    }
  };

  const getAnimationClass = (): string => {
    if (!animationState.isAnimating) return '';
    
    return `animation-step-${animationState.currentStep}`;
  };

  return (
    <div className="animation-engine" data-testid="animation-engine">
      <div 
        className={`animation-text ${getAnimationClass()}`}
        data-testid="animation-text"
        data-step={animationState.currentStep}
        data-is-animating={animationState.isAnimating}
      >
        {getCurrentText()}
      </div>
    </div>
  );
};

export default AnimationEngine;