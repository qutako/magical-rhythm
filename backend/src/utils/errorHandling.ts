// Server-side error handling utilities
// Implements fallback algorithms, rate limiting, and dead letter queue configuration

import { APIGatewayProxyResult } from 'aws-lambda';
import { createErrorResponse } from './response';

export enum ServerErrorType {
  BEDROCK_FAILURE = 'BEDROCK_FAILURE',
  RATE_LIMIT_EXCEEDED = 'RATE_LIMIT_EXCEEDED',
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  TIMEOUT_ERROR = 'TIMEOUT_ERROR',
  NETWORK_ERROR = 'NETWORK_ERROR',
  UNKNOWN_ERROR = 'UNKNOWN_ERROR'
}

export enum ErrorSeverity {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL'
}

export interface ServerError {
  id: string;
  type: ServerErrorType;
  severity: ErrorSeverity;
  message: string;
  timestamp: Date;
  context?: any;
  retryable: boolean;
  functionName?: string;
  isServerError?: true; // Type guard property
}

export interface RateLimitConfig {
  maxRequests: number;
  windowMs: number;
  enabled: boolean;
}

export interface FallbackConfig {
  enableFallbacks: boolean;
  fallbackTimeout: number;
  maxFallbackAttempts: number;
}

const DEFAULT_RATE_LIMIT: RateLimitConfig = {
  maxRequests: 100, // 100 requests per window
  windowMs: 60000, // 1 minute window
  enabled: process.env.NODE_ENV !== 'test' // Disable rate limiting during tests
};

const DEFAULT_FALLBACK_CONFIG: FallbackConfig = {
  enableFallbacks: true,
  fallbackTimeout: 1000, // 1 second timeout for fallbacks
  maxFallbackAttempts: 3
};

class ServerErrorHandler {
  private rateLimitStore: Map<string, { count: number; resetTime: number }> = new Map();
  private errorHistory: ServerError[] = [];
  private rateLimitConfig: RateLimitConfig;
  private fallbackConfig: FallbackConfig;

  constructor(
    rateLimitConfig: Partial<RateLimitConfig> = {},
    fallbackConfig: Partial<FallbackConfig> = {}
  ) {
    this.rateLimitConfig = { ...DEFAULT_RATE_LIMIT, ...rateLimitConfig };
    this.fallbackConfig = { ...DEFAULT_FALLBACK_CONFIG, ...fallbackConfig };
  }

  // Create a standardized server error
  // Note: Sensitive information is sanitized before logging
  createError(
    type: ServerErrorType,
    message: string,
    severity: ErrorSeverity = ErrorSeverity.MEDIUM,
    context?: any,
    functionName?: string
  ): ServerError {
    const error: ServerError = {
      id: `server-error-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      type,
      severity,
      message: this.sanitizeLogMessage(message),
      timestamp: new Date(),
      context: this.sanitizeContext(context),
      retryable: this.isRetryable(type),
      functionName,
      isServerError: true // Type guard property
    };

    this.errorHistory.push(error);
    
    // Log error with appropriate level (sanitized)
    if (severity === ErrorSeverity.CRITICAL || severity === ErrorSeverity.HIGH) {
      console.error('Server Error:', this.getSafeLogOutput(error));
    } else {
      console.warn('Server Warning:', this.getSafeLogOutput(error));
    }

    return error;
  }

  // Sanitize log message to prevent sensitive data exposure
  private sanitizeLogMessage(message: string): string {
    return message
      .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/g, 'Bearer [REDACTED]') // JWT tokens
      .replace(/api[_-]?key[=:]\s*["']?[A-Za-z0-9]+["']?/gi, 'api_key=[REDACTED]') // API keys
      .replace(/password[=:]\s*["']?[^"'\s]+["']?/gi, 'password=[REDACTED]') // Passwords
      .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g, '[EMAIL]') // Emails
      .substring(0, 500); // Limit length
  }

  // Sanitize context to remove sensitive data
  private sanitizeContext(context: any): any {
    if (!context) return undefined;
    
    try {
      const sanitized = JSON.parse(JSON.stringify(context));
      
      // Remove potentially sensitive fields
      const sensitiveFields = ['password', 'token', 'apiKey', 'secret', 'authorization', 'cookie'];
      
      const sanitizeObject = (obj: any): any => {
        if (typeof obj !== 'object' || obj === null) return obj;
        
        for (const key of Object.keys(obj)) {
          if (sensitiveFields.some(f => key.toLowerCase().includes(f))) {
            obj[key] = '[REDACTED]';
          } else if (typeof obj[key] === 'object') {
            obj[key] = sanitizeObject(obj[key]);
          }
        }
        return obj;
      };
      
      return sanitizeObject(sanitized);
    } catch {
      return { note: 'Context could not be serialized' };
    }
  }

  // Get safe output for logging
  private getSafeLogOutput(error: ServerError): object {
    return {
      id: error.id,
      type: error.type,
      severity: error.severity,
      message: error.message,
      timestamp: error.timestamp,
      retryable: error.retryable,
      functionName: error.functionName
      // Intentionally exclude context from logs
    };
  }

  // Check if error type is retryable
  private isRetryable(type: ServerErrorType): boolean {
    return [
      ServerErrorType.BEDROCK_FAILURE,
      ServerErrorType.TIMEOUT_ERROR,
      ServerErrorType.NETWORK_ERROR
    ].includes(type);
  }

  // Rate limiting implementation
  checkRateLimit(clientId: string): { allowed: boolean; resetTime?: number } {
    if (!this.rateLimitConfig.enabled) {
      return { allowed: true };
    }

    const now = Date.now();
    const key = clientId;
    const existing = this.rateLimitStore.get(key);

    if (!existing || now > existing.resetTime) {
      // New window or expired window
      this.rateLimitStore.set(key, {
        count: 1,
        resetTime: now + this.rateLimitConfig.windowMs
      });
      return { allowed: true };
    }

    if (existing.count >= this.rateLimitConfig.maxRequests) {
      return { 
        allowed: false, 
        resetTime: existing.resetTime 
      };
    }

    // Increment count
    existing.count++;
    this.rateLimitStore.set(key, existing);
    return { allowed: true };
  }

  // Clean up expired rate limit entries
  cleanupRateLimit(): void {
    const now = Date.now();
    for (const [key, value] of this.rateLimitStore.entries()) {
      if (now > value.resetTime) {
        this.rateLimitStore.delete(key);
      }
    }
  }

  // Bedrock fallback algorithms
  async handleBedrockFailure<T>(
    operation: () => Promise<T>,
    fallbackOperation: () => Promise<T> | T,
    context?: any
  ): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      const serverError = this.createError(
        ServerErrorType.BEDROCK_FAILURE,
        `Bedrock operation failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        ErrorSeverity.MEDIUM,
        { originalError: error, context }
      );

      if (this.fallbackConfig.enableFallbacks) {
        console.log('Attempting fallback operation...');
        try {
          return await Promise.resolve(fallbackOperation());
        } catch (fallbackError) {
          console.error('Fallback operation also failed:', fallbackError);
          throw serverError;
        }
      }

      throw serverError;
    }
  }

  // Timeout wrapper for operations
  async withTimeout<T>(
    operation: () => Promise<T>,
    timeoutMs: number,
    context?: any
  ): Promise<T> {
    let timeoutId: NodeJS.Timeout | undefined;
    
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        const error = this.createError(
          ServerErrorType.TIMEOUT_ERROR,
          `Operation timed out after ${timeoutMs}ms`,
          ErrorSeverity.MEDIUM,
          context
        );
        reject(error);
      }, timeoutMs);
      // Unref the timer so it doesn't keep the process alive
      if (timeoutId.unref) {
        timeoutId.unref();
      }
    });

    try {
      const result = await Promise.race([operation(), timeoutPromise]);
      // Clear the timeout if operation completed successfully
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      return result;
    } catch (error) {
      // Clear the timeout on error as well
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      if (isServerError(error)) {
        throw error;
      }
      throw this.createError(
        ServerErrorType.UNKNOWN_ERROR,
        error instanceof Error ? error.message : 'Unknown error',
        ErrorSeverity.HIGH,
        { originalError: error, context }
      );
    }
  }

  // Convert server error to API Gateway response
  errorToResponse(error: ServerError, requestOrigin?: string): APIGatewayProxyResult {
    let statusCode = 500;
    
    switch (error.type) {
      case ServerErrorType.VALIDATION_ERROR:
        statusCode = 400;
        break;
      case ServerErrorType.RATE_LIMIT_EXCEEDED:
        statusCode = 429;
        break;
      case ServerErrorType.TIMEOUT_ERROR:
        statusCode = 408;
        break;
      case ServerErrorType.BEDROCK_FAILURE:
      case ServerErrorType.NETWORK_ERROR:
        statusCode = 503;
        break;
      default:
        statusCode = 500;
    }

    return createErrorResponse(statusCode, error.message, requestOrigin);
  }

  // Get error statistics
  getErrorStats(): { 
    total: number; 
    byType: Record<string, number>; 
    bySeverity: Record<string, number> 
  } {
    const byType: Record<string, number> = {};
    const bySeverity: Record<string, number> = {};

    this.errorHistory.forEach(error => {
      byType[error.type] = (byType[error.type] || 0) + 1;
      bySeverity[error.severity] = (bySeverity[error.severity] || 0) + 1;
    });

    return {
      total: this.errorHistory.length,
      byType,
      bySeverity
    };
  }

  // Clear error history (for testing or maintenance)
  clearErrorHistory(): void {
    this.errorHistory = [];
  }

  // Update configuration
  updateRateLimitConfig(config: Partial<RateLimitConfig>): void {
    this.rateLimitConfig = { ...this.rateLimitConfig, ...config };
  }

  updateFallbackConfig(config: Partial<FallbackConfig>): void {
    this.fallbackConfig = { ...this.fallbackConfig, ...config };
  }
}

// Fallback word associations for player agent
export const FALLBACK_WORDS = {
  studious: ['学習', '研究', '本', '知識', '勉強'],
  gal: ['かわいい', 'おしゃれ', 'トレンド', 'ファッション', 'メイク'],
  oldman: ['昔', '思い出', '伝統', '経験', '人生']
} as const;

// Fallback word selection
export function getFallbackWord(persona: 'studious' | 'gal' | 'oldman', previousWord?: string): string {
  const words = FALLBACK_WORDS[persona];
  
  // Simple hash-based selection for consistency
  if (previousWord) {
    const hash = previousWord.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
    return words[hash % words.length];
  }
  
  // Random selection if no previous word
  return words[Math.floor(Math.random() * words.length)];
}

// Judge agent fallback - default to valid to avoid false eliminations
export function getFallbackJudgment(): { isValid: boolean; confidence: number } {
  return {
    isValid: true,
    confidence: 0.5 // Low confidence to indicate fallback
  };
}

// Retry wrapper with exponential backoff
export async function withRetry<T>(
  operation: () => Promise<T>,
  maxAttempts: number = 3,
  baseDelay: number = 1000,
  _context?: any
): Promise<T> {
  let lastError: any;
  
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      
      if (attempt < maxAttempts) {
        const delay = baseDelay * Math.pow(2, attempt - 1);
        console.log(`Attempt ${attempt} failed, retrying in ${delay}ms...`);
        await new Promise<void>(resolve => {
          const timerId = setTimeout(() => resolve(), delay);
          // Unref the timer so it doesn't keep the process alive
          if (timerId.unref) {
            timerId.unref();
          }
        });
      }
    }
  }
  
  throw lastError;
}

// Request throttling middleware
export function createThrottleMiddleware(
  errorHandler: ServerErrorHandler
) {
  return (clientId: string) => {
    const rateLimitResult = errorHandler.checkRateLimit(clientId);
    
    if (!rateLimitResult.allowed) {
      const error = errorHandler.createError(
        ServerErrorType.RATE_LIMIT_EXCEEDED,
        'Rate limit exceeded',
        ErrorSeverity.MEDIUM,
        { clientId, resetTime: rateLimitResult.resetTime }
      );
      
      throw error;
    }
  };
}

// Export singleton instance
export const serverErrorHandler = new ServerErrorHandler();

// Export class for testing or custom instances
export { ServerErrorHandler };

// Type guard function for ServerError
export function isServerError(error: any): error is ServerError {
  return error && typeof error === 'object' && error.isServerError === true;
}

// Utility function for Lambda error handling
export function handleLambdaError(
  error: any,
  functionName: string,
  context?: any,
  requestOrigin?: string
): APIGatewayProxyResult {
  if (isServerError(error)) {
    return serverErrorHandler.errorToResponse(error, requestOrigin);
  }

  const serverError = serverErrorHandler.createError(
    ServerErrorType.UNKNOWN_ERROR,
    error instanceof Error ? error.message : 'Unknown error',
    ErrorSeverity.HIGH,
    { originalError: error, context },
    functionName
  );

  return serverErrorHandler.errorToResponse(serverError, requestOrigin);
}