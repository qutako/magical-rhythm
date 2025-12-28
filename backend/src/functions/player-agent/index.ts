// Player Agent Lambda function
// Implements AI word association generation with three personas
// Enhanced with comprehensive error handling and fallback algorithms

import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';
import { 
  PlayerAgentHandler, 
  PlayerAgentRequest, 
  PlayerAgentResponse, 
  AIPersona 
} from '../../types/lambda';
import { createResponse } from '../../utils/response';
import { 
  serverErrorHandler, 
  ServerErrorType, 
  ErrorSeverity,
  getFallbackWord,
  withRetry,
  createThrottleMiddleware,
  handleLambdaError
} from '../../utils/errorHandling';

// Initialize Bedrock client with latency optimization and error handling
const bedrockClient = new BedrockRuntimeClient({
  region: process.env.BEDROCK_REGION || 'us-east-1',
  // Add retry configuration
  maxAttempts: 2, // Limit retries to maintain response time
});

// Nova 2 Lite requires inference profile - use global cross-region profile format
const MODEL_ID = process.env.BEDROCK_MODEL_ID || 'global.amazon.nova-2-lite-v1:0';
const FUNCTION_NAME = 'player-agent';

// Create throttle middleware
const throttleCheck = createThrottleMiddleware(serverErrorHandler);

// Persona-specific prompts optimized for minimal token usage
// Include game rules: words must be related and NOT already used
const PERSONA_PROMPTS = {
  studious: (word: string, usedWords: string[]) => {
    const usedList = usedWords.length > 0 ? `\nDo NOT use these words (already used): ${usedWords.join(', ')}` : '';
    return `Word association game. Say a word related to "${word}".${usedList}\nRespond with one Japanese word only.`;
  },
  gal: (word: string, usedWords: string[]) => {
    const usedList = usedWords.length > 0 ? `\nDo NOT use these words (already used): ${usedWords.join(', ')}` : '';
    return `Word association game. Say a trendy word related to "${word}".${usedList}\nRespond with one Japanese word only.`;
  },
  oldman: (word: string, usedWords: string[]) => {
    const usedList = usedWords.length > 0 ? `\nDo NOT use these words (already used): ${usedWords.join(', ')}` : '';
    return `Word association game. Say a traditional word related to "${word}".${usedList}\nRespond with one Japanese word only.`;
  }
};

// Generate word association using Bedrock Nova 2 Lite with fallback
async function generateWordAssociation(previousWord: string, persona: AIPersona, usedWords: string[] = []): Promise<string> {
  const bedrockOperation = async (): Promise<string> => {
    const prompt = PERSONA_PROMPTS[persona](previousWord, usedWords);
    
    // Amazon Nova 2 Lite request format
    const requestBody = {
      inferenceConfig: {
        max_new_tokens: 10, // Minimal tokens for single word response
        temperature: 0.7,
      },
      messages: [
        {
          role: "user",
          content: [{ text: prompt }]
        }
      ]
    };

    const command = new InvokeModelCommand({
      modelId: MODEL_ID,
      contentType: 'application/json',
      accept: 'application/json',
      body: JSON.stringify(requestBody)
    });

    const response = await bedrockClient.send(command);
    const responseBody = JSON.parse(new TextDecoder().decode(response.body));
    
    // Extract the word from Nova 2 Lite's response
    const generatedText = responseBody.output?.message?.content?.[0]?.text?.trim() || '';
    
    // Extract just the word (remove any extra text)
    const word = generatedText.split(/\s+/)[0].replace(/[^\w\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]/g, '');
    
    if (!word) {
      throw new Error('No valid word extracted from Bedrock response');
    }
    
    // Check if word is in used words list
    if (usedWords.map(w => w.toLowerCase()).includes(word.toLowerCase())) {
      throw new Error('Generated word is a duplicate');
    }
    
    return word;
  };

  const fallbackOperation = (): string => {
    console.log(`Using fallback word for persona: ${persona}`);
    // Get fallback word that's not in used words
    let fallbackWord = getFallbackWord(persona, previousWord);
    let attempts = 0;
    while (usedWords.map(w => w.toLowerCase()).includes(fallbackWord.toLowerCase()) && attempts < 5) {
      fallbackWord = getFallbackWord(persona, previousWord + attempts);
      attempts++;
    }
    return fallbackWord;
  };

  try {
    // Use error handler with timeout and fallback
    return await serverErrorHandler.withTimeout(
      () => serverErrorHandler.handleBedrockFailure(
        bedrockOperation,
        fallbackOperation,
        { previousWord, persona }
      ),
      2500, // 2.5 second timeout (slightly longer than Bedrock timeout)
      { previousWord, persona, functionName: FUNCTION_NAME }
    );
  } catch (error) {
    console.error('All word generation attempts failed, using final fallback:', error);
    return fallbackOperation();
  }
}

// Validate request body with enhanced error handling
function validateRequest(body: any): PlayerAgentRequest {
  if (!body || typeof body !== 'object') {
    const error = serverErrorHandler.createError(
      ServerErrorType.VALIDATION_ERROR,
      'Invalid request body: must be a JSON object',
      ErrorSeverity.MEDIUM,
      { body },
      FUNCTION_NAME
    );
    throw error;
  }
  
  if (!body.previousWord || typeof body.previousWord !== 'string') {
    const error = serverErrorHandler.createError(
      ServerErrorType.VALIDATION_ERROR,
      'previousWord is required and must be a string',
      ErrorSeverity.MEDIUM,
      { body },
      FUNCTION_NAME
    );
    throw error;
  }
  
  if (!body.persona || !['studious', 'gal', 'oldman'].includes(body.persona)) {
    const error = serverErrorHandler.createError(
      ServerErrorType.VALIDATION_ERROR,
      'persona is required and must be one of: studious, gal, oldman',
      ErrorSeverity.MEDIUM,
      { body },
      FUNCTION_NAME
    );
    throw error;
  }

  // Validate word length
  const trimmedWord = body.previousWord.trim();
  if (trimmedWord.length === 0) {
    const error = serverErrorHandler.createError(
      ServerErrorType.VALIDATION_ERROR,
      'previousWord cannot be empty',
      ErrorSeverity.MEDIUM,
      { body },
      FUNCTION_NAME
    );
    throw error;
  }

  if (trimmedWord.length > 100) {
    const error = serverErrorHandler.createError(
      ServerErrorType.VALIDATION_ERROR,
      'previousWord is too long (max 100 characters)',
      ErrorSeverity.MEDIUM,
      { body },
      FUNCTION_NAME
    );
    throw error;
  }
  
  return {
    previousWord: trimmedWord,
    persona: body.persona as AIPersona,
    gameContext: Array.isArray(body.gameContext) ? body.gameContext : undefined
  };
}

export const handler: PlayerAgentHandler = async (
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> => {
  const startTime = Date.now();
  const requestOrigin = event.headers?.origin || event.headers?.Origin;
  
  try {
    // Handle CORS preflight
    if (event.httpMethod === 'OPTIONS') {
      return createResponse(200, {}, requestOrigin);
    }

    // Extract client ID for rate limiting
    // Use X-Forwarded-For header if behind a proxy, otherwise use source IP
    // Note: In production, configure API Gateway to pass the real client IP
    const forwardedFor = event.headers?.['X-Forwarded-For'] || event.headers?.['x-forwarded-for'];
    const sourceIp = event.requestContext?.identity?.sourceIp;
    const clientId = forwardedFor?.split(',')[0]?.trim() || sourceIp || 'unknown';
    
    // Check rate limiting
    try {
      throttleCheck(clientId);
    } catch (error) {
      return handleLambdaError(error, FUNCTION_NAME, { clientId }, requestOrigin);
    }

    // Parse request body with error handling
    let requestBody: any;
    try {
      // Check for excessively large payloads
      if (event.body && event.body.length > 10000) {
        const error = serverErrorHandler.createError(
          ServerErrorType.VALIDATION_ERROR,
          'Request body too large',
          ErrorSeverity.MEDIUM,
          undefined,
          FUNCTION_NAME
        );
        return serverErrorHandler.errorToResponse(error, requestOrigin);
      }
      
      requestBody = JSON.parse(event.body || '{}');
    } catch (parseError) {
      const error = serverErrorHandler.createError(
        ServerErrorType.VALIDATION_ERROR,
        'Invalid JSON in request body',
        ErrorSeverity.MEDIUM,
        undefined,
        FUNCTION_NAME
      );
      return serverErrorHandler.errorToResponse(error, requestOrigin);
    }
    
    // Validate request
    let request: PlayerAgentRequest;
    try {
      request = validateRequest(requestBody);
    } catch (error) {
      return handleLambdaError(error, FUNCTION_NAME, undefined, requestOrigin);
    }
    
    // Generate word association with retry logic
    let word: string;
    const usedWords = request.gameContext || [];
    try {
      word = await withRetry(
        () => generateWordAssociation(request.previousWord, request.persona, usedWords),
        2, // Max 2 attempts to maintain response time
        500, // 500ms base delay
        undefined
      );
    } catch (error) {
      // Final fallback if all retries fail
      console.error('All word generation attempts failed, using emergency fallback');
      word = getFallbackWord(request.persona, request.previousWord);
    }
    
    const responseTime = Date.now() - startTime;
    
    // Log performance metrics (without sensitive data)
    if (responseTime > 2000) {
      serverErrorHandler.createError(
        ServerErrorType.TIMEOUT_ERROR,
        `Slow response time: ${responseTime}ms`,
        ErrorSeverity.LOW,
        { responseTime },
        FUNCTION_NAME
      );
    }

    const response: PlayerAgentResponse = {
      word,
      responseTime
    };
    
    return createResponse(200, {
      success: true,
      data: response
    }, requestOrigin);
    
  } catch (error) {
    console.error('Player Agent unexpected error');
    return handleLambdaError(error, FUNCTION_NAME, undefined, requestOrigin);
  } finally {
    // Cleanup rate limit store periodically
    if (Math.random() < 0.1) { // 10% chance to cleanup
      serverErrorHandler.cleanupRateLimit();
    }
  }
};