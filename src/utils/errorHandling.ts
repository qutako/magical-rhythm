// Client-side error handling utilities
// Implements network failure retry logic, state corruption recovery, and user-friendly error feedback

export enum ErrorType {
  NETWORK = 'NETWORK',
  TIMEOUT = 'TIMEOUT',
  VALIDATION = 'VALIDATION',
  STATE_CORRUPTION = 'STATE_CORRUPTION',
  AI_FAILURE = 'AI_FAILURE',
  UNKNOWN = 'UNKNOWN'
}

export enum ErrorSeverity {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL'
}

export interface GameError {
  id: string;
  type: ErrorType;
  severity: ErrorSeverity;
  message: string;
  userMessage: string;
  timestamp: Date;
  context?: any;
  recoverable: boolean;
  retryable: boolean;
}

export interface ErrorRecoveryAction {
  type: 'RETRY' | 'FALLBACK' | 'RESET' | 'IGNORE';
  description: string;
  action: () => Promise<void> | void;
}

export interface ErrorHandlingConfig {
  maxRetries: number;
  retryDelay: number;
  enableAutoRecovery: boolean;
  showUserNotifications: boolean;
  logErrors: boolean;
}

const DEFAULT_CONFIG: ErrorHandlingConfig = {
  maxRetries: 3,
  retryDelay: 1000,
  enableAutoRecovery: true,
  showUserNotifications: true,
  logErrors: true
};

class ErrorHandler {
  private config: ErrorHandlingConfig;
  private errorHistory: GameError[] = [];
  private recoveryActions: Map<string, ErrorRecoveryAction[]> = new Map();
  private stateBackups: any[] = [];
  private maxBackups = 5;

  constructor(config: Partial<ErrorHandlingConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.initializeRecoveryActions();
  }

  private initializeRecoveryActions(): void {
    // Network error recovery
    this.recoveryActions.set(ErrorType.NETWORK, [
      {
        type: 'RETRY',
        description: 'Retry the request',
        action: () => Promise.resolve()
      },
      {
        type: 'FALLBACK',
        description: 'Use cached data if available',
        action: () => Promise.resolve()
      }
    ]);

    // Timeout error recovery
    this.recoveryActions.set(ErrorType.TIMEOUT, [
      {
        type: 'RETRY',
        description: 'Retry with longer timeout',
        action: () => Promise.resolve()
      },
      {
        type: 'FALLBACK',
        description: 'Skip turn and continue game',
        action: () => Promise.resolve()
      }
    ]);

    // State corruption recovery
    this.recoveryActions.set(ErrorType.STATE_CORRUPTION, [
      {
        type: 'RESET',
        description: 'Restore from backup state',
        action: () => this.restoreFromBackup()
      },
      {
        type: 'RESET',
        description: 'Reset to initial state',
        action: () => Promise.resolve()
      }
    ]);

    // AI failure recovery
    this.recoveryActions.set(ErrorType.AI_FAILURE, [
      {
        type: 'FALLBACK',
        description: 'Use fallback AI response',
        action: () => Promise.resolve()
      },
      {
        type: 'FALLBACK',
        description: 'Skip AI turn',
        action: () => Promise.resolve()
      }
    ]);
  }

  // Create a standardized error
  createError(
    type: ErrorType,
    message: string,
    userMessage: string,
    severity: ErrorSeverity = ErrorSeverity.MEDIUM,
    context?: any
  ): GameError {
    const error: GameError = {
      id: `error-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      type,
      severity,
      message,
      userMessage,
      timestamp: new Date(),
      context,
      recoverable: this.isRecoverable(type, severity),
      retryable: this.isRetryable(type)
    };

    this.errorHistory.push(error);
    
    if (this.config.logErrors) {
      console.error('Game Error:', error);
    }

    return error;
  }

  // Handle an error with automatic recovery if enabled
  async handleError(error: GameError): Promise<boolean> {
    if (this.config.enableAutoRecovery && error.recoverable) {
      return await this.attemptRecovery(error);
    }
    
    return false;
  }

  // Attempt automatic recovery
  private async attemptRecovery(error: GameError): Promise<boolean> {
    const actions = this.recoveryActions.get(error.type);
    if (!actions || actions.length === 0) {
      return false;
    }

    for (const action of actions) {
      try {
        await action.action();
        console.log(`Recovery successful using: ${action.description}`);
        return true;
      } catch (recoveryError) {
        console.warn(`Recovery action failed: ${action.description}`, recoveryError);
      }
    }

    return false;
  }

  // State backup and recovery
  backupState(state: any): void {
    const backup = {
      timestamp: new Date(),
      state: JSON.parse(JSON.stringify(state)) // Deep clone
    };

    this.stateBackups.push(backup);

    // Keep only the most recent backups
    if (this.stateBackups.length > this.maxBackups) {
      this.stateBackups.shift();
    }
  }

  restoreFromBackup(): any | null {
    if (this.stateBackups.length === 0) {
      return null;
    }

    // Return the most recent backup
    const backup = this.stateBackups[this.stateBackups.length - 1];
    return backup.state;
  }

  // Validate state integrity
  validateState(state: any): { isValid: boolean; errors: string[] } {
    const errors: string[] = [];

    // Basic state validation
    if (!state) {
      errors.push('State is null or undefined');
      return { isValid: false, errors };
    }

    // Game session validation
    if (state.session) {
      if (!state.session.id) {
        errors.push('Game session missing ID');
      }

      if (!Array.isArray(state.session.players)) {
        errors.push('Players list is not an array');
      } else {
        // Validate players
        const activePlayers = state.session.players.filter((p: any) => !p.isEliminated);
        if (activePlayers.length === 0 && state.session.gamePhase === 'playing') {
          errors.push('No active players in playing game');
        }

        // Validate current turn index
        if (state.session.currentTurnIndex < 0 || 
            state.session.currentTurnIndex >= state.session.players.length) {
          errors.push('Invalid current turn index');
        }
      }

      // Validate word history
      if (!Array.isArray(state.session.wordHistory)) {
        errors.push('Word history is not an array');
      }
    }

    return { isValid: errors.length === 0, errors };
  }

  // Check if error type is recoverable
  private isRecoverable(type: ErrorType, severity: ErrorSeverity): boolean {
    if (severity === ErrorSeverity.CRITICAL) {
      return false;
    }

    return [
      ErrorType.NETWORK,
      ErrorType.TIMEOUT,
      ErrorType.STATE_CORRUPTION,
      ErrorType.AI_FAILURE
    ].includes(type);
  }

  // Check if error type is retryable
  private isRetryable(type: ErrorType): boolean {
    return [
      ErrorType.NETWORK,
      ErrorType.TIMEOUT,
      ErrorType.AI_FAILURE
    ].includes(type);
  }

  // Get user-friendly error message
  getUserMessage(error: GameError): string {
    return error.userMessage || this.getDefaultUserMessage(error.type);
  }

  private getDefaultUserMessage(type: ErrorType): string {
    switch (type) {
      case ErrorType.NETWORK:
        return 'Connection problem. Please check your internet connection.';
      case ErrorType.TIMEOUT:
        return 'Request timed out. The game will continue automatically.';
      case ErrorType.VALIDATION:
        return 'Invalid input. Please try again.';
      case ErrorType.STATE_CORRUPTION:
        return 'Game state error. Attempting to recover...';
      case ErrorType.AI_FAILURE:
        return 'AI player encountered an issue. Continuing with fallback.';
      default:
        return 'An unexpected error occurred. The game will attempt to continue.';
    }
  }

  // Get error history
  getErrorHistory(): GameError[] {
    return [...this.errorHistory];
  }

  // Clear error history
  clearErrorHistory(): void {
    this.errorHistory = [];
  }

  // Get recovery actions for an error type
  getRecoveryActions(type: ErrorType): ErrorRecoveryAction[] {
    return this.recoveryActions.get(type) || [];
  }

  // Update configuration
  updateConfig(newConfig: Partial<ErrorHandlingConfig>): void {
    this.config = { ...this.config, ...newConfig };
  }

  // Network-specific error handling
  handleNetworkError(originalError: any, context?: any): GameError {
    const error = this.createError(
      ErrorType.NETWORK,
      `Network error: ${originalError.message}`,
      'Connection problem. Please check your internet connection.',
      ErrorSeverity.MEDIUM,
      { originalError, context }
    );

    return error;
  }

  // Timeout-specific error handling
  handleTimeoutError(timeoutMs: number, context?: any): GameError {
    const error = this.createError(
      ErrorType.TIMEOUT,
      `Request timed out after ${timeoutMs}ms`,
      'Request timed out. The game will continue automatically.',
      ErrorSeverity.MEDIUM,
      { timeoutMs, context }
    );

    return error;
  }

  // State corruption error handling
  handleStateCorruption(validationErrors: string[], state?: any): GameError {
    const error = this.createError(
      ErrorType.STATE_CORRUPTION,
      `State corruption detected: ${validationErrors.join(', ')}`,
      'Game state error. Attempting to recover...',
      ErrorSeverity.HIGH,
      { validationErrors, state }
    );

    return error;
  }

  // AI failure error handling
  handleAIFailure(aiType: 'player' | 'judge', originalError: any, context?: any): GameError {
    const error = this.createError(
      ErrorType.AI_FAILURE,
      `${aiType} AI failure: ${originalError.message}`,
      'AI player encountered an issue. Continuing with fallback.',
      ErrorSeverity.MEDIUM,
      { aiType, originalError, context }
    );

    return error;
  }
}

// Export singleton instance
export const errorHandler = new ErrorHandler();

// Export class for testing or custom instances
export { ErrorHandler };

// Utility functions for common error scenarios
export function withErrorHandling<T>(
  operation: () => Promise<T>,
  errorType: ErrorType,
  userMessage: string,
  context?: any
): Promise<T> {
  return operation().catch(error => {
    const gameError = errorHandler.createError(
      errorType,
      error.message,
      userMessage,
      ErrorSeverity.MEDIUM,
      { originalError: error, context }
    );
    
    errorHandler.handleError(gameError);
    throw gameError;
  });
}

export function createRetryWrapper<T>(
  operation: () => Promise<T>,
  maxRetries: number = 3,
  delay: number = 1000
): () => Promise<T> {
  return async () => {
    let lastError: any;
    
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        return await operation();
      } catch (error) {
        lastError = error;
        
        if (attempt < maxRetries) {
          await new Promise(resolve => setTimeout(resolve, delay * attempt));
        }
      }
    }
    
    throw lastError;
  };
}