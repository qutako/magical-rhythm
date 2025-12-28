// API contract interfaces for Lambda functions

import { AIPersona } from './game';

// Player Agent API
export interface PlayerAgentRequest {
  previousWord: string;
  persona: AIPersona;
  gameContext?: string[];
}

export interface PlayerAgentResponse {
  word: string;
  responseTime: number;
}

// Judge Agent API
export interface JudgeRequest {
  previousWord: string;
  currentWord: string;
  context?: string[];
}

export interface JudgeResponse {
  isValid: boolean;
  confidence: number;
  responseTime: number;
  reason?: string; // Explanation for the judgment
}

// Common API response wrapper
export interface APIResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  timestamp: string;
}

// Lambda function response format
export interface LambdaResponse {
  statusCode: number;
  headers: {
    'Content-Type': string;
    'Access-Control-Allow-Origin': string;
    'Access-Control-Allow-Methods': string;
    'Access-Control-Allow-Headers': string;
  };
  body: string;
}