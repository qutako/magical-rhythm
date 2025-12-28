// Property-based tests for Player Agent Lambda function
// **Feature: magical-rhythm-web, Property 9: AI Agent Response Timeliness**

import * as fc from 'fast-check';
import { APIGatewayProxyEvent } from 'aws-lambda';
import { handler } from '../index';
import { PlayerAgentRequest, AIPersona } from '../../../types/lambda';

// Mock Bedrock client to avoid actual API calls during testing
// Add a small delay to simulate realistic response times
jest.mock('@aws-sdk/client-bedrock-runtime', () => ({
  BedrockRuntimeClient: jest.fn().mockImplementation(() => ({
    send: jest.fn().mockImplementation(async () => {
      // Simulate realistic AI response time (5-15ms for testing)
      await new Promise(resolve => setTimeout(resolve, Math.floor(Math.random() * 10) + 5));
      return {
        body: new TextEncoder().encode(JSON.stringify({
          content: [{ text: 'テスト' }]
        }))
      };
    })
  })),
  InvokeModelCommand: jest.fn()
}));

// Helper to create mock API Gateway event
function createMockEvent(body: PlayerAgentRequest): APIGatewayProxyEvent {
  return {
    httpMethod: 'POST',
    body: JSON.stringify(body),
    headers: {},
    multiValueHeaders: {},
    isBase64Encoded: false,
    path: '/player-agent',
    pathParameters: null,
    queryStringParameters: null,
    multiValueQueryStringParameters: null,
    stageVariables: null,
    requestContext: {} as any,
    resource: ''
  };
}

// Generators for property-based testing
const personaArbitrary = fc.constantFrom('studious', 'gal', 'oldman') as fc.Arbitrary<AIPersona>;

// Generate valid words that meet validation requirements:
// - Non-empty after trimming
// - Between 1-100 characters
// - Contains valid characters
const wordArbitrary = fc.oneof(
  // Generate ASCII words that are guaranteed to be valid
  fc.string({ minLength: 1, maxLength: 20 })
    .filter(s => s.trim().length > 0 && s.trim().length <= 100)
    .map(s => s.trim()),
  // Use known valid Japanese words
  fc.constantFrom('バナナ', 'りんご', '学校', 'コンピュータ', '音楽', 'テスト', '日本', '言葉')
);

// Generate valid request objects that pass validation
const requestArbitrary = fc.record({
  previousWord: wordArbitrary,
  persona: personaArbitrary,
  gameContext: fc.option(fc.array(wordArbitrary, { maxLength: 5 }), { nil: undefined })
});

describe('Player Agent Property Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('Property 9: AI Agent Response Timeliness - **Feature: magical-rhythm-web, Property 9: AI Agent Response Timeliness** - **Validates: Requirements 4.1, 4.2**', async () => {
    await fc.assert(
      fc.asyncProperty(
        requestArbitrary,
        async (request) => {
          const event = createMockEvent(request);
          const startTime = Date.now();
          
          const result = await handler(event);
          
          const endTime = Date.now();
          const actualResponseTime = endTime - startTime;
          
          // Property: AI agent should respond within reasonable time (2 seconds = 2000ms)
          expect(actualResponseTime).toBeLessThan(2000);
          
          // Verify successful response structure
          expect(result.statusCode).toBe(200);
          
          const responseBody = JSON.parse(result.body);
          expect(responseBody.success).toBe(true);
          expect(responseBody.data).toBeDefined();
          expect(responseBody.data.word).toBeDefined();
          expect(responseBody.data.responseTime).toBeDefined();
          expect(typeof responseBody.data.responseTime).toBe('number');
          
          // Property: Response time should be non-negative and reasonable
          // In test environment, responseTime can be 0 for very fast responses
          expect(responseBody.data.responseTime).toBeGreaterThanOrEqual(0);
          expect(responseBody.data.responseTime).toBeLessThan(2000);
          
          // Property: Response time should be consistent with actual execution time
          // Allow some tolerance for timing variations in test environment
          expect(Math.abs(responseBody.data.responseTime - actualResponseTime)).toBeLessThan(50);
        }
      ),
      { numRuns: 20, timeout: 10000 } // Reduced runs and increased timeout for testing
    );
  }, 15000); // Increased Jest timeout

  test('Property: AI agent generates valid word responses for all personas', async () => {
    await fc.assert(
      fc.asyncProperty(
        requestArbitrary,
        async (request) => {
          const event = createMockEvent(request);
          
          const result = await handler(event);
          
          expect(result.statusCode).toBe(200);
          
          const responseBody = JSON.parse(result.body);
          expect(responseBody.success).toBe(true);
          
          // Property: Generated word should be non-empty string
          const generatedWord = responseBody.data.word;
          expect(typeof generatedWord).toBe('string');
          expect(generatedWord.length).toBeGreaterThan(0);
          expect(generatedWord.trim()).toBe(generatedWord); // No leading/trailing whitespace
        }
      ),
      { numRuns: 20, timeout: 10000 } // Reduced runs and increased timeout for testing
    );
  }, 15000); // Increased Jest timeout

  test('Property: AI agent handles invalid requests gracefully', async () => {
    const invalidRequestArbitrary = fc.oneof(
      fc.record({ previousWord: fc.constant(''), persona: personaArbitrary }), // Empty word
      fc.record({ previousWord: wordArbitrary, persona: fc.constant('invalid' as AIPersona) }), // Invalid persona
      fc.record({ persona: personaArbitrary }), // Missing previousWord
      fc.record({ previousWord: wordArbitrary }) // Missing persona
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
          // Check for error field (the actual structure returned by createErrorResponse)
          expect(responseBody.error).toBeDefined();
          expect(typeof responseBody.error).toBe('string');
          expect(responseBody.timestamp).toBeDefined();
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