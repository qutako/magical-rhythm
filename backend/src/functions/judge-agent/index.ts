// Judge Agent Lambda function
// Implements binary word association validation using Amazon Nova 2 Lite
// Enhanced with comprehensive error handling and fallback algorithms

import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';
import { 
  JudgeAgentHandler, 
  JudgeRequest, 
  JudgeResponse 
} from '../../types/lambda';
import { createResponse } from '../../utils/response';
import { 
  serverErrorHandler, 
  ServerErrorType, 
  ErrorSeverity,
  getFallbackJudgment,
  withRetry,
  createThrottleMiddleware,
  handleLambdaError
} from '../../utils/errorHandling';

// Initialize Bedrock client with error handling
const bedrockClient = new BedrockRuntimeClient({
  region: process.env.BEDROCK_REGION || 'us-east-1',
  // Add retry configuration
  maxAttempts: 2, // Limit retries to maintain response time
});

// Nova 2 Lite requires inference profile - use global cross-region profile format
const MODEL_ID = process.env.BEDROCK_MODEL_ID || 'global.amazon.nova-2-lite-v1:0';
const FUNCTION_NAME = 'judge-agent';

// Create throttle middleware
const throttleCheck = createThrottleMiddleware(serverErrorHandler);

// Optimized prompt for binary word association validation with reason
// Include game rules about duplicates
function createJudgePrompt(previousWord: string, currentWord: string): string {
  return `Word association game. Is "${currentWord}" related to "${previousWord}"?
Answer in this format:
VALID: yes or no
REASON: brief explanation in Japanese (10 words max)`;
}

// Check if word is a duplicate
function isDuplicateWord(word: string, usedWords: string[]): boolean {
  return usedWords.map(w => w.toLowerCase()).includes(word.toLowerCase());
}

// Validate word association using Bedrock Nova 2 Lite with fallback
async function validateWordAssociation(previousWord: string, currentWord: string): Promise<{ isValid: boolean; confidence: number; reason: string }> {
  const bedrockOperation = async (): Promise<{ isValid: boolean; confidence: number; reason: string }> => {
    const prompt = createJudgePrompt(previousWord, currentWord);
    
    // Amazon Nova 2 Lite request format
    const requestBody = {
      inferenceConfig: {
        max_new_tokens: 50, // Allow more tokens for reason
        temperature: 0.1, // Low temperature for consistent binary classification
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
    
    // Extract the response from Nova 2 Lite
    const generatedText = responseBody.output?.message?.content?.[0]?.text?.trim() || '';
    
    // Parse response for VALID and REASON
    const validMatch = generatedText.match(/VALID:\s*(yes|no)/i);
    const reasonMatch = generatedText.match(/REASON:\s*(.+?)(?:\n|$)/i);
    
    const isValid = validMatch ? validMatch[1].toLowerCase() === 'yes' : generatedText.toLowerCase().includes('yes');
    const reason = reasonMatch ? reasonMatch[1].trim() : (isValid ? `${previousWord}と${currentWord}は関連があります` : `${previousWord}と${currentWord}は関連がありません`);
    
    // Simple confidence scoring based on response clarity
    let confidence = 0.8; // Default confidence
    if (validMatch) {
      confidence = 0.95; // High confidence for clear responses
    } else if (generatedText.toLowerCase().includes('yes') || generatedText.toLowerCase().includes('no')) {
      confidence = 0.85; // Medium-high confidence for partial matches
    } else {
      confidence = 0.6; // Lower confidence for unclear responses
    }
    
    return { isValid, confidence, reason };
  };

  const fallbackOperation = (): { isValid: boolean; confidence: number; reason: string } => {
    console.log(`Using fallback judgment for words: ${previousWord} -> ${currentWord}`);
    const fallback = getFallbackJudgment();
    return {
      ...fallback,
      reason: '判定できませんでした（フォールバック）'
    };
  };

  try {
    // Use error handler with timeout and fallback
    return await serverErrorHandler.withTimeout(
      () => serverErrorHandler.handleBedrockFailure(
        bedrockOperation,
        fallbackOperation,
        { previousWord, currentWord }
      ),
      3000, // 3 second timeout (increased from 2s)
      { previousWord, currentWord, functionName: FUNCTION_NAME }
    );
  } catch (error) {
    console.error('All validation attempts failed, using final fallback:', error);
    const fallback = getFallbackJudgment();
    return {
      ...fallback,
      reason: '判定できませんでした（フォールバック）'
    };
  }
}

// Validate request body with enhanced error handling
function validateRequest(body: any): JudgeRequest {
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
  
  if (!body.currentWord || typeof body.currentWord !== 'string') {
    const error = serverErrorHandler.createError(
      ServerErrorType.VALIDATION_ERROR,
      'currentWord is required and must be a string',
      ErrorSeverity.MEDIUM,
      { body },
      FUNCTION_NAME
    );
    throw error;
  }

  // Validate word lengths
  const trimmedPrevious = body.previousWord.trim();
  const trimmedCurrent = body.currentWord.trim();
  
  if (trimmedPrevious.length === 0 || trimmedCurrent.length === 0) {
    const error = serverErrorHandler.createError(
      ServerErrorType.VALIDATION_ERROR,
      'Words cannot be empty',
      ErrorSeverity.MEDIUM,
      { body },
      FUNCTION_NAME
    );
    throw error;
  }

  if (trimmedPrevious.length > 100 || trimmedCurrent.length > 100) {
    const error = serverErrorHandler.createError(
      ServerErrorType.VALIDATION_ERROR,
      'Words are too long (max 100 characters each)',
      ErrorSeverity.MEDIUM,
      { body },
      FUNCTION_NAME
    );
    throw error;
  }
  
  return {
    previousWord: trimmedPrevious,
    currentWord: trimmedCurrent,
    context: Array.isArray(body.context) ? body.context : undefined
  };
}

export const handler: JudgeAgentHandler = async (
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
    let request: JudgeRequest;
    try {
      request = validateRequest(requestBody);
    } catch (error) {
      return handleLambdaError(error, FUNCTION_NAME, undefined, requestOrigin);
    }
    
    // First check for duplicate word (instant elimination)
    const usedWords = request.context || [];
    if (isDuplicateWord(request.currentWord, usedWords)) {
      console.log(`Duplicate word detected: ${request.currentWord}`);
      const responseTime = Date.now() - startTime;
      const response: JudgeResponse = {
        isValid: false,
        confidence: 1.0, // 100% confident it's invalid (duplicate)
        responseTime,
        reason: 'この言葉はすでに使われています'
      };
      
      return createResponse(200, {
        success: true,
        data: response,
        timestamp: new Date().toISOString()
      }, requestOrigin);
    }
    
    // Validate word association with retry logic
    let validationResult: { isValid: boolean; confidence: number };
    try {
      validationResult = await withRetry(
        () => validateWordAssociation(request.previousWord, request.currentWord),
        2, // Max 2 attempts to maintain response time
        300, // 300ms base delay
        undefined
      );
    } catch (error) {
      // Final fallback if all retries fail
      console.error('All validation attempts failed, using emergency fallback');
      validationResult = getFallbackJudgment();
    }
    
    const responseTime = Date.now() - startTime;
    
    // Log performance metrics (without sensitive data)
    if (responseTime > 1500) {
      serverErrorHandler.createError(
        ServerErrorType.TIMEOUT_ERROR,
        `Slow response time: ${responseTime}ms`,
        ErrorSeverity.LOW,
        { responseTime },
        FUNCTION_NAME
      );
    }

    const response: JudgeResponse = {
      isValid: validationResult.isValid,
      confidence: validationResult.confidence,
      responseTime,
      reason: (validationResult as any).reason
    };
    
    return createResponse(200, {
      success: true,
      data: response,
      timestamp: new Date().toISOString()
    }, requestOrigin);
    
  } catch (error) {
    console.error('Judge Agent unexpected error');
    return handleLambdaError(error, FUNCTION_NAME, undefined, requestOrigin);
  } finally {
    // Cleanup rate limit store periodically
    if (Math.random() < 0.1) { // 10% chance to cleanup
      serverErrorHandler.cleanupRateLimit();
    }
  }
};