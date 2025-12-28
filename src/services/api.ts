// API client for Lambda functions
// Enhanced with comprehensive error handling and retry logic

import { PlayerAgentRequest, PlayerAgentResponse, JudgeRequest, JudgeResponse, APIResponse } from '../types/api';

// Configuration - will be set from environment variables
const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:3001';

// Error types for better error handling
export class APIError extends Error {
  constructor(
    message: string,
    public statusCode?: number,
    public retryable: boolean = false
  ) {
    super(message);
    this.name = 'APIError';
  }
}

export class NetworkError extends APIError {
  constructor(message: string) {
    super(message, undefined, true);
    this.name = 'NetworkError';
  }
}

export class TimeoutError extends APIError {
  constructor(message: string) {
    super(message, 408, true);
    this.name = 'TimeoutError';
  }
}

// Retry configuration
interface RetryConfig {
  maxRetries: number;
  baseDelay: number;
  maxDelay: number;
  backoffMultiplier: number;
  retryableStatusCodes: number[];
}

const DEFAULT_RETRY_CONFIG: RetryConfig = {
  maxRetries: 3,
  baseDelay: 1000, // 1 second
  maxDelay: 8000, // 8 seconds
  backoffMultiplier: 2,
  retryableStatusCodes: [408, 429, 500, 502, 503, 504],
};

class APIClient {
  private baseUrl: string;
  private retryConfig: RetryConfig;
  private connectionPool: Map<string, AbortController> = new Map();
  private warmConnections: Set<string> = new Set();
  private maxPoolSize = 5;

  constructor(baseUrl: string = API_BASE_URL, retryConfig: Partial<RetryConfig> = {}) {
    this.baseUrl = baseUrl;
    this.retryConfig = { ...DEFAULT_RETRY_CONFIG, ...retryConfig };
    this.initializeConnectionPool();
  }

  private async initializeConnectionPool(): Promise<void> {
    // Pre-warm connections for better performance
    try {
      const warmupPromises = Array.from({ length: 3 }, async (_, index) => {
        const connectionId = `warmup-${index}`;
        this.warmConnections.add(connectionId);
        
        // Make a lightweight request to warm up the connection
        try {
          await this.healthCheck();
        } catch (error) {
          // Ignore warmup failures
        }
      });
      
      await Promise.allSettled(warmupPromises);
    } catch (error) {
      console.warn('Connection pool warmup failed:', error);
    }
  }

  private getConnectionId(endpoint: string): string {
    return `${this.baseUrl}${endpoint}`;
  }

  private manageConnection(connectionId: string, controller: AbortController): void {
    // Clean up old connections if pool is full
    if (this.connectionPool.size >= this.maxPoolSize) {
      const oldestConnection = this.connectionPool.keys().next().value;
      if (oldestConnection) {
        const oldController = this.connectionPool.get(oldestConnection);
        if (oldController) {
          oldController.abort();
        }
        this.connectionPool.delete(oldestConnection);
      }
    }
    
    this.connectionPool.set(connectionId, controller);
  }

  private async sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  private calculateDelay(attempt: number): number {
    const delay = this.retryConfig.baseDelay * Math.pow(this.retryConfig.backoffMultiplier, attempt - 1);
    // Add jitter to prevent thundering herd
    const jitter = Math.random() * 0.1 * delay;
    return Math.min(delay + jitter, this.retryConfig.maxDelay);
  }

  private isRetryableError(error: any, statusCode?: number): boolean {
    // Network errors are always retryable
    if (error instanceof NetworkError || error instanceof TimeoutError) {
      return true;
    }
    
    // Check if status code is retryable
    if (statusCode && this.retryConfig.retryableStatusCodes.includes(statusCode)) {
      return true;
    }
    
    // Check for network-related errors
    if (error?.name === 'TypeError' && error?.message?.includes('fetch')) {
      return true;
    }
    
    return false;
  }

  private async makeRequest<T>(
    endpoint: string,
    data: any,
    timeout: number = 5000,
    _useConnectionPool: boolean = true
  ): Promise<APIResponse<T>> {
    const url = `${this.baseUrl}${endpoint}`;
    
    console.log(`[API] Making request to ${url}`, { data, timeout });
    
    for (let attempt = 1; attempt <= this.retryConfig.maxRetries + 1; attempt++) {
      // Always create a fresh AbortController for each request attempt
      // Reusing aborted controllers causes immediate failures
      const controller = new AbortController();
      
      try {
        const timeoutId = setTimeout(() => {
          console.log(`[API] Request timeout after ${timeout}ms, aborting...`);
          controller.abort();
        }, timeout);
        
        console.log(`[API] Attempt ${attempt}: fetching ${url}`);
        
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(data),
          signal: controller.signal,
        });

        clearTimeout(timeoutId);
        
        console.log(`[API] Response received: ${response.status} ${response.statusText}`);

        if (!response.ok) {
          const errorText = await response.text();
          let errorMessage: string;
          
          try {
            const errorData = JSON.parse(errorText);
            errorMessage = errorData.error || `HTTP ${response.status}: ${response.statusText}`;
          } catch {
            errorMessage = `HTTP ${response.status}: ${response.statusText}`;
          }
          
          const error = new APIError(errorMessage, response.status, 
            this.isRetryableError(null, response.status));
          
          if (attempt <= this.retryConfig.maxRetries && error.retryable) {
            const delay = this.calculateDelay(attempt);
            console.warn(`Request failed (attempt ${attempt}), retrying in ${delay}ms:`, errorMessage);
            await this.sleep(delay);
            continue;
          }
          
          throw error;
        }

        const result = await response.json();
        return result;
        
      } catch (error: any) {
        // Handle abort/timeout errors
        if (error.name === 'AbortError') {
          const timeoutError = new TimeoutError(`Request timeout after ${timeout}ms`);
          
          if (attempt <= this.retryConfig.maxRetries) {
            const delay = this.calculateDelay(attempt);
            console.warn(`Request timeout (attempt ${attempt}), retrying in ${delay}ms`);
            await this.sleep(delay);
            continue;
          }
          
          throw timeoutError;
        }
        
        // Handle network errors
        if (error?.name === 'TypeError' && error?.message?.includes('fetch')) {
          if (attempt <= this.retryConfig.maxRetries) {
            const delay = this.calculateDelay(attempt);
            console.warn(`Network error (attempt ${attempt}), retrying in ${delay}ms:`, error.message);
            await this.sleep(delay);
            continue;
          }
          
          throw new NetworkError(`Network error: ${error.message}`);
        }
        
        // Handle other retryable errors
        if (attempt <= this.retryConfig.maxRetries && this.isRetryableError(error)) {
          const delay = this.calculateDelay(attempt);
          console.warn(`Request failed (attempt ${attempt}), retrying in ${delay}ms:`, error.message);
          await this.sleep(delay);
          continue;
        }
        
        // Re-throw non-retryable errors or when max retries exceeded
        throw error instanceof APIError ? error : new APIError(error?.message || 'Unknown error');
      }
    }

    throw new APIError('Max retries exceeded');
  }

  async callPlayerAgent(request: PlayerAgentRequest): Promise<PlayerAgentResponse> {
    try {
      const response = await this.makeRequest<PlayerAgentResponse>('/player-agent', request, 5000);
      
      if (!response.success || !response.data) {
        throw new APIError(response.error || 'Player agent request failed');
      }
      
      return response.data;
    } catch (error) {
      console.error('Player agent call failed:', error);
      throw error;
    }
  }

  async callJudgeAgent(request: JudgeRequest): Promise<JudgeResponse> {
    try {
      const response = await this.makeRequest<JudgeResponse>('/judge-agent', request, 5000);
      
      if (!response.success || !response.data) {
        throw new APIError(response.error || 'Judge agent request failed');
      }
      
      return response.data;
    } catch (error) {
      console.error('Judge agent call failed:', error);
      throw error;
    }
  }

  // Asynchronous call handling for game flow
  async callPlayerAgentAsync(request: PlayerAgentRequest): Promise<PlayerAgentResponse> {
    return new Promise((resolve, reject) => {
      this.callPlayerAgent(request)
        .then(resolve)
        .catch(reject);
    });
  }

  async callJudgeAgentAsync(request: JudgeRequest): Promise<JudgeResponse> {
    return new Promise((resolve, reject) => {
      this.callJudgeAgent(request)
        .then(resolve)
        .catch(reject);
    });
  }

  // Batch processing for multiple requests
  async batchPlayerAgentCalls(requests: PlayerAgentRequest[]): Promise<(PlayerAgentResponse | Error)[]> {
    const promises = requests.map(request => 
      this.callPlayerAgent(request).catch(error => error)
    );
    
    return Promise.all(promises);
  }

  // Health check endpoint
  async healthCheck(): Promise<boolean> {
    try {
      const response = await fetch(`${this.baseUrl}/health`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });
      
      return response.ok;
    } catch {
      return false;
    }
  }

  // Update base URL (useful for environment switching)
  updateBaseUrl(newBaseUrl: string): void {
    this.baseUrl = newBaseUrl;
  }

  // Update retry configuration
  updateRetryConfig(newConfig: Partial<RetryConfig>): void {
    this.retryConfig = { ...this.retryConfig, ...newConfig };
  }

  // Prefetching support methods
  async callPlayerAgentWithPrefetch(request: PlayerAgentRequest): Promise<PlayerAgentResponse> {
    try {
      // Use shorter timeout for prefetch requests to maintain game rhythm
      const response = await this.makeRequest<PlayerAgentResponse>('/player-agent', request, 2500, true);
      
      if (!response.success || !response.data) {
        throw new APIError(response.error || 'Player agent request failed');
      }
      
      return response.data;
    } catch (error) {
      console.error('Player agent prefetch call failed:', error);
      throw error;
    }
  }

  // Connection pool management
  clearConnectionPool(): void {
    // Abort all active connections
    Array.from(this.connectionPool.values()).forEach(controller => {
      controller.abort();
    });
    this.connectionPool.clear();
    this.warmConnections.clear();
  }

  getConnectionPoolStats(): { size: number; warmConnections: number } {
    return {
      size: this.connectionPool.size,
      warmConnections: this.warmConnections.size
    };
  }

  // Warm up connections for better performance
  async warmUpConnections(count: number = 3): Promise<void> {
    const warmupPromises = Array.from({ length: count }, async (_, index) => {
      try {
        await this.healthCheck();
        this.warmConnections.add(`warmup-${Date.now()}-${index}`);
      } catch (error) {
        // Ignore warmup failures
      }
    });
    
    await Promise.allSettled(warmupPromises);
  }
}

// Export singleton instance
export const apiClient = new APIClient();

// Export class for testing or custom instances
export { APIClient };