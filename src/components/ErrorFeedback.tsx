// User-friendly error feedback UI component
import React, { useState, useEffect } from 'react';
import { GameError, ErrorSeverity, ErrorRecoveryAction } from '../utils/errorHandling';
import './ErrorFeedback.css';

export interface ErrorFeedbackProps {
  error: GameError | null;
  onDismiss: () => void;
  onRetry?: () => void;
  onRecover?: (action: ErrorRecoveryAction) => void;
  autoHideDelay?: number; // milliseconds
}

export const ErrorFeedback: React.FC<ErrorFeedbackProps> = ({
  error,
  onDismiss,
  onRetry,
  onRecover,
  autoHideDelay = 5000
}) => {
  const [isVisible, setIsVisible] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);

  // Show/hide animation
  useEffect(() => {
    if (error) {
      setIsVisible(true);
      setIsAnimating(true);
      
      // Auto-hide for low severity errors
      if (error.severity === ErrorSeverity.LOW && autoHideDelay > 0) {
        const timer = setTimeout(() => {
          setIsAnimating(false);
          setTimeout(() => {
            onDismiss();
          }, 300);
        }, autoHideDelay);
        
        return () => clearTimeout(timer);
      }
    } else {
      setIsAnimating(false);
      const timer = setTimeout(() => setIsVisible(false), 300); // Animation duration
      return () => clearTimeout(timer);
    }
  }, [error, autoHideDelay, onDismiss]);

  const handleDismiss = () => {
    setIsAnimating(false);
    setTimeout(() => {
      onDismiss();
    }, 300);
  };

  const handleRetry = () => {
    if (onRetry) {
      onRetry();
    }
    handleDismiss();
  };

  const handleRecover = (action: ErrorRecoveryAction) => {
    if (onRecover) {
      onRecover(action);
    }
    handleDismiss();
  };

  if (!isVisible || !error) {
    return null;
  }

  const getSeverityClass = (severity: ErrorSeverity): string => {
    switch (severity) {
      case ErrorSeverity.LOW:
        return 'error-low';
      case ErrorSeverity.MEDIUM:
        return 'error-medium';
      case ErrorSeverity.HIGH:
        return 'error-high';
      case ErrorSeverity.CRITICAL:
        return 'error-critical';
      default:
        return 'error-medium';
    }
  };

  const getIcon = (severity: ErrorSeverity): string => {
    switch (severity) {
      case ErrorSeverity.LOW:
        return '⚠️';
      case ErrorSeverity.MEDIUM:
        return '⚠️';
      case ErrorSeverity.HIGH:
        return '❌';
      case ErrorSeverity.CRITICAL:
        return '🚨';
      default:
        return '⚠️';
    }
  };

  return (
    <div className={`error-feedback ${getSeverityClass(error.severity)} ${isAnimating ? 'visible' : 'hidden'}`}>
      <div className="error-content">
        <div className="error-header">
          <span className="error-icon">{getIcon(error.severity)}</span>
          <span className="error-title">
            {error.severity === ErrorSeverity.CRITICAL ? 'Critical Error' : 'Game Notice'}
          </span>
          <button 
            className="error-close"
            onClick={handleDismiss}
            aria-label="Dismiss error"
          >
            ×
          </button>
        </div>
        
        <div className="error-message">
          {error.userMessage}
        </div>
        
        {(error.retryable || error.recoverable) && (
          <div className="error-actions">
            {error.retryable && onRetry && (
              <button 
                className="error-button retry-button"
                onClick={handleRetry}
              >
                Try Again
              </button>
            )}
            
            {error.recoverable && onRecover && (
              <button 
                className="error-button recover-button"
                onClick={() => {
                  // For now, just trigger a generic recovery
                  // In a full implementation, you might show recovery options
                  const action: ErrorRecoveryAction = {
                    type: 'FALLBACK',
                    description: 'Continue with fallback',
                    action: () => Promise.resolve()
                  };
                  handleRecover(action);
                }}
              >
                Continue
              </button>
            )}
          </div>
        )}
        
        {error.severity === ErrorSeverity.LOW && (
          <div className="error-auto-hide">
            This message will disappear automatically
          </div>
        )}
      </div>
    </div>
  );
};

// Toast-style error notifications for non-blocking errors
export interface ErrorToastProps {
  errors: GameError[];
  onDismissError: (errorId: string) => void;
  maxVisible?: number;
}

export const ErrorToast: React.FC<ErrorToastProps> = ({
  errors,
  onDismissError,
  maxVisible = 3
}) => {
  // Show only the most recent errors
  const visibleErrors = errors.slice(-maxVisible);

  return (
    <div className="error-toast-container">
      {visibleErrors.map((error, index) => (
        <div 
          key={error.id}
          className={`error-toast ${getSeverityClass(error.severity)}`}
          style={{ 
            bottom: `${index * 80 + 20}px`,
            zIndex: 1000 + index
          }}
        >
          <div className="toast-content">
            <span className="toast-icon">{getIcon(error.severity)}</span>
            <span className="toast-message">{error.userMessage}</span>
            <button 
              className="toast-close"
              onClick={() => onDismissError(error.id)}
              aria-label="Dismiss notification"
            >
              ×
            </button>
          </div>
        </div>
      ))}
    </div>
  );
};

// Helper functions (duplicated from main component for toast)
function getSeverityClass(severity: ErrorSeverity): string {
  switch (severity) {
    case ErrorSeverity.LOW:
      return 'error-low';
    case ErrorSeverity.MEDIUM:
      return 'error-medium';
    case ErrorSeverity.HIGH:
      return 'error-high';
    case ErrorSeverity.CRITICAL:
      return 'error-critical';
    default:
      return 'error-medium';
  }
}

function getIcon(severity: ErrorSeverity): string {
  switch (severity) {
    case ErrorSeverity.LOW:
      return '⚠️';
    case ErrorSeverity.MEDIUM:
      return '⚠️';
    case ErrorSeverity.HIGH:
      return '❌';
    case ErrorSeverity.CRITICAL:
      return '🚨';
    default:
      return '⚠️';
  }
}

export default ErrorFeedback;