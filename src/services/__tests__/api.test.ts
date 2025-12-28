// Unit tests for API client
import { APIClient, APIError } from '../api';
import { PlayerAgentRequest, JudgeRequest } from '../../types/api';

// Mock fetch globally
global.fetch = jest.fn();

describe('APIClient', () => {
  let apiClient: APIClient;
  const mockFetch = fetch as jest.MockedFunction<typeof fetch>;

  beforeEach(() => {
    apiClient = new APIClient('https://test-api.example.com');
    mockFetch.mockClear();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('callPlayerAgent', () => {
    const mockRequest: PlayerAgentRequest = {
      previousWord: 'バナナ',
      persona: 'studious',
    };

    it('should successfully call player agent', async () => {
      const mockResponse = {
        success: true,
        data: { word: '学習', responseTime: 500 },
        timestamp: '2024-01-01T00:00:00.000Z',
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      } as Response);

      const result = await apiClient.callPlayerAgent(mockRequest);

      expect(result).toEqual({ word: '学習', responseTime: 500 });
      expect(mockFetch).toHaveBeenCalledWith(
        'https://test-api.example.com/player-agent',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(mockRequest),
        })
      );
    });

    it('should handle API errors', async () => {
      const mockErrorResponse = {
        success: false,
        error: 'Invalid persona',
        timestamp: '2024-01-01T00:00:00.000Z',
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => mockErrorResponse,
      } as Response);

      await expect(apiClient.callPlayerAgent(mockRequest)).rejects.toThrow('Invalid persona');
    });

    it('should handle HTTP errors', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 400,
        statusText: 'Bad Request',
        text: async () => '{"error": "Invalid request"}',
      } as Response);

      await expect(apiClient.callPlayerAgent(mockRequest)).rejects.toThrow(APIError);
    });

    it('should retry on retryable errors', async () => {
      // First call fails with 500, second succeeds
      mockFetch
        .mockResolvedValueOnce({
          ok: false,
          status: 500,
          statusText: 'Internal Server Error',
          text: async () => 'Server Error',
        } as Response)
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            success: true,
            data: { word: '学習', responseTime: 500 },
            timestamp: '2024-01-01T00:00:00.000Z',
          }),
        } as Response);

      const result = await apiClient.callPlayerAgent(mockRequest);

      expect(result).toEqual({ word: '学習', responseTime: 500 });
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });
  });

  describe('callJudgeAgent', () => {
    const mockRequest: JudgeRequest = {
      previousWord: 'バナナ',
      currentWord: '学習',
    };

    it('should successfully call judge agent', async () => {
      const mockResponse = {
        success: true,
        data: { isValid: true, confidence: 0.85, responseTime: 300 },
        timestamp: '2024-01-01T00:00:00.000Z',
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      } as Response);

      const result = await apiClient.callJudgeAgent(mockRequest);

      expect(result).toEqual({ isValid: true, confidence: 0.85, responseTime: 300 });
    });

    it('should handle network errors with retries', async () => {
      // Create test client with shorter delays
      const testClient = new APIClient('https://test-api.example.com', {
        maxRetries: 2,
        baseDelay: 10,
        maxDelay: 50,
      });

      // Mock all retries to fail with network error
      mockFetch
        .mockRejectedValueOnce(new TypeError('Failed to fetch'))
        .mockRejectedValueOnce(new TypeError('Failed to fetch'))
        .mockRejectedValueOnce(new TypeError('Failed to fetch'));

      await expect(testClient.callJudgeAgent(mockRequest)).rejects.toThrow('Network error: Failed to fetch');
    });
  });

  describe('async methods', () => {
    it('should handle async player agent calls', async () => {
      const mockRequest: PlayerAgentRequest = {
        previousWord: 'バナナ',
        persona: 'gal',
      };

      const mockResponse = {
        success: true,
        data: { word: 'かわいい', responseTime: 400 },
        timestamp: '2024-01-01T00:00:00.000Z',
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      } as Response);

      const result = await apiClient.callPlayerAgentAsync(mockRequest);

      expect(result).toEqual({ word: 'かわいい', responseTime: 400 });
    });
  });

  describe('batch processing', () => {
    it('should handle batch player agent calls', async () => {
      const requests: PlayerAgentRequest[] = [
        { previousWord: 'バナナ', persona: 'studious' },
        { previousWord: 'りんご', persona: 'gal' },
      ];

      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            success: true,
            data: { word: '学習', responseTime: 500 },
            timestamp: '2024-01-01T00:00:00.000Z',
          }),
        } as Response)
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            success: true,
            data: { word: 'かわいい', responseTime: 400 },
            timestamp: '2024-01-01T00:00:00.000Z',
          }),
        } as Response);

      const results = await apiClient.batchPlayerAgentCalls(requests);

      expect(results).toHaveLength(2);
      expect(results[0]).toEqual({ word: '学習', responseTime: 500 });
      expect(results[1]).toEqual({ word: 'かわいい', responseTime: 400 });
    });
  });

  describe('configuration', () => {
    it('should update base URL', () => {
      apiClient.updateBaseUrl('https://new-api.example.com');
      // This would be tested by making a request and checking the URL
    });

    it('should update retry configuration', () => {
      apiClient.updateRetryConfig({ maxRetries: 5, baseDelay: 2000 });
      // This would be tested by triggering retries and checking behavior
    });
  });
});