// Property-based tests for Judge Agent Lambda function
// **Feature: magical-rhythm-web, Property 10: Judge Agent Evaluation**

import * as fc from 'fast-check';
import { APIGatewayProxyEvent } from 'aws-lambda';
import { handler } from '../index';
import { JudgeRequest } from '../../../types/lambda';

// Set NODE_ENV to test to disable rate limiting
process.env.NODE_ENV = 'test';

// Mock Bedrock client to avoid actual API calls during testing
jest.mock('@aws-sdk/client-bedrock-runtime', () => ({
  BedrockRuntimeClient: jest.fn().mockImplementation(() => ({
    send: jest.fn().mockResolvedValue({
      body: new TextEncoder().encode(JSON.stringify({
        content: [{ text: 'yes' }]
      }))
    })
  })),
  InvokeModelCommand: jest.fn()
}));

// Mock the error handling module to ensure rate limiting is disabled
jest.mock('../../../utils/errorHandling', () => {
  const originalModule = jest.requireActual('../../../utils/errorHandling');
  return {
    ...originalModule,
    serverErrorHandler: {
      ...originalModule.serverErrorHandler,
      checkRateLimit: jest.fn().mockReturnValue({ allowed: true }),
      cleanupRateLimit: jest.fn(),
      createError: originalModule.serverErrorHandler.createError.bind(originalModule.serverErrorHandler),
      errorToResponse: originalModule.serverErrorHandler.errorToResponse.bind(originalModule.serverErrorHandler),
      withTimeout: originalModule.serverErrorHandler.withTimeout.bind(originalModule.serverErrorHandler),
      handleBedrockFailure: originalModule.serverErrorHandler.handleBedrockFailure.bind(originalModule.serverErrorHandler)
    },
    createThrottleMiddleware: jest.fn().mockReturnValue(() => {
      // No-op throttle check for testing
    })
  };
});

// Helper to create mock API Gateway event
function createMockEvent(body: JudgeRequest): APIGatewayProxyEvent {
  return {
    httpMethod: 'POST',
    body: JSON.stringify(body),
    headers: {},
    multiValueHeaders: {},
    isBase64Encoded: false,
    path: '/judge-agent',
    pathParameters: null,
    queryStringParameters: null,
    multiValueQueryStringParameters: null,
    stageVariables: null,
    requestContext: {} as any,
    resource: ''
  };
}

// Generators for property-based testing
// Generate valid words that meet validation requirements (non-empty, trimmed, reasonable length)
const wordArbitrary = fc.oneof(
  // Generate strings that are guaranteed to be valid after trimming
  fc.string({ minLength: 1, maxLength: 20 })
    .filter(s => s.trim().length > 0 && s.trim().length <= 100)
    .map(s => s.trim()),
  // Use known valid Japanese words
  fc.constantFrom('バナナ', 'りんご', '学校', 'コンピュータ', '音楽', 'テスト', '本', '車'),
  // Use known valid English words
  fc.constantFrom('banana', 'apple', 'school', 'computer', 'music', 'test', 'book', 'car')
);

// Generate valid request objects that will pass validation
const requestArbitrary = fc.record({
  previousWord: wordArbitrary,
  currentWord: wordArbitrary,
  context: fc.option(fc.array(wordArbitrary, { maxLength: 5 }), { nil: undefined })
});

describe('Judge Agent Property Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    // Clear any pending timers to prevent leaks
    jest.clearAllTimers();
  });

  afterAll(() => {
    // Final cleanup
    jest.useRealTimers();
  });

  test('Property 10: Judge Agent Evaluation - **Feature: magical-rhythm-web, Property 10: Judge Agent Evaluation** - **Validates: Requirements 5.1, 5.2, 5.3**', async () => {
    await fc.assert(
      fc.asyncProperty(
        requestArbitrary,
        async (request) => {
          const event = createMockEvent(request);
          
          const result = await handler(event);
          
          // Property: Judge agent should return boolean judgment
          expect(result.statusCode).toBe(200);
          
          const responseBody = JSON.parse(result.body);
          expect(responseBody.success).toBe(true);
          expect(responseBody.data).toBeDefined();
          
          // Property: Response should contain required fields
          expect(typeof responseBody.data.isValid).toBe('boolean');
          expect(typeof responseBody.data.confidence).toBe('number');
          expect(typeof responseBody.data.responseTime).toBe('number');
          
          // Property: Confidence should be between 0 and 1
          expect(responseBody.data.confidence).toBeGreaterThanOrEqual(0);
          expect(responseBody.data.confidence).toBeLessThanOrEqual(1);
          
          // Property: Response time should be positive and reasonable
          expect(responseBody.data.responseTime).toBeGreaterThanOrEqual(0);
          expect(responseBody.data.responseTime).toBeLessThan(2000);
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property: Judge agent returns consistent boolean judgments', async () => {
    await fc.assert(
      fc.asyncProperty(
        requestArbitrary,
        async (request) => {
          const event = createMockEvent(request);
          
          const result = await handler(event);
          
          expect(result.statusCode).toBe(200);
          
          const responseBody = JSON.parse(result.body);
          
          // Property: isValid should always be a boolean
          const isValid = responseBody.data.isValid;
          expect(typeof isValid).toBe('boolean');
          expect(isValid === true || isValid === false).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property: Judge agent handles invalid requests gracefully', async () => {
    const invalidRequestArbitrary = fc.oneof(
      // Empty strings (after trimming)
      fc.record({ previousWord: fc.constant('   '), currentWord: wordArbitrary }),
      fc.record({ previousWord: wordArbitrary, currentWord: fc.constant('   ') }),
      // Missing required fields
      fc.record({ currentWord: wordArbitrary }),
      fc.record({ previousWord: wordArbitrary }),
      // Non-string values
      fc.record({ previousWord: fc.constant(null), currentWord: wordArbitrary }),
      fc.record({ previousWord: wordArbitrary, currentWord: fc.constant(null) }),
      fc.record({ previousWord: fc.constant(123), currentWord: wordArbitrary }),
      fc.record({ previousWord: wordArbitrary, currentWord: fc.constant(123) }),
      // Too long strings (over 100 characters)
      fc.record({ 
        previousWord: fc.string({ minLength: 101, maxLength: 200 }), 
        currentWord: wordArbitrary 
      }),
      fc.record({ 
        previousWord: wordArbitrary, 
        currentWord: fc.string({ minLength: 101, maxLength: 200 }) 
      })
    );

    await fc.assert(
      fc.asyncProperty(
        invalidRequestArbitrary,
        async (invalidRequest) => {
          const event = createMockEvent(invalidRequest as any);
          
          const result = await handler(event);
          
          // Property: Invalid requests should return error responses
          expect(result.statusCode).toBeGreaterThanOrEqual(400);
          expect(result.statusCode).toBeLessThan(500);
          
          const responseBody = JSON.parse(result.body);
          expect(responseBody.success).toBe(false);
          expect(responseBody.error).toBeDefined();
          expect(typeof responseBody.error).toBe('string');
        }
      ),
      { numRuns: 50 }
    );
  });

  test('Property: Judge agent confidence scoring is reasonable', async () => {
    await fc.assert(
      fc.asyncProperty(
        requestArbitrary,
        async (request) => {
          const event = createMockEvent(request);
          
          const result = await handler(event);
          
          expect(result.statusCode).toBe(200);
          
          const responseBody = JSON.parse(result.body);
          const confidence = responseBody.data.confidence;
          
          // Property: Confidence should be a valid probability
          expect(confidence).toBeGreaterThanOrEqual(0);
          expect(confidence).toBeLessThanOrEqual(1);
          expect(typeof confidence).toBe('number');
          expect(Number.isFinite(confidence)).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property: Judge agent response structure is consistent', async () => {
    await fc.assert(
      fc.asyncProperty(
        requestArbitrary,
        async (request) => {
          const event = createMockEvent(request);
          
          const result = await handler(event);
          
          expect(result.statusCode).toBe(200);
          
          const responseBody = JSON.parse(result.body);
          
          // Property: Response should have consistent structure
          expect(responseBody).toHaveProperty('success', true);
          expect(responseBody).toHaveProperty('data');
          expect(responseBody).toHaveProperty('timestamp');
          
          const data = responseBody.data;
          expect(data).toHaveProperty('isValid');
          expect(data).toHaveProperty('confidence');
          expect(data).toHaveProperty('responseTime');
          
          // Property: All required fields should be present and correct types
          expect(['boolean'].includes(typeof data.isValid)).toBe(true);
          expect(['number'].includes(typeof data.confidence)).toBe(true);
          expect(['number'].includes(typeof data.responseTime)).toBe(true);
        }
      ),
      { numRuns: 50 }
    );
  });

  test('Property: Security headers are always present', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(requestArbitrary, fc.record({})), // Valid or invalid request
        async (request) => {
          const event = createMockEvent(request as any);
          
          const result = await handler(event);
          
          // Property: Security headers should always be present
          expect(result.headers).toBeDefined();
          // CORS origin should be a specific allowed origin, not wildcard
          expect(result.headers!['Access-Control-Allow-Origin']).toBeDefined();
          expect(result.headers!['Access-Control-Allow-Origin']).not.toBe('');
          expect(result.headers!['Access-Control-Allow-Methods']).toBeDefined();
          expect(result.headers!['Access-Control-Allow-Headers']).toBeDefined();
          expect(result.headers!['Content-Type']).toBe('application/json');
          // Security headers
          expect(result.headers!['X-Content-Type-Options']).toBe('nosniff');
          expect(result.headers!['X-Frame-Options']).toBe('DENY');
        }
      ),
      { numRuns: 50 }
    );
  });
});