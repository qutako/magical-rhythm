// Lambda function types and interfaces

import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';

// Re-export common types for backend use
export type AIPersona = 'studious' | 'gal' | 'oldman';

// Player Agent types
export interface PlayerAgentRequest {
  previousWord: string;
  persona: AIPersona;
  gameContext?: string[];
}

export interface PlayerAgentResponse {
  word: string;
  responseTime: number;
}

// Judge Agent types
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

// Lambda handler types
export type PlayerAgentHandler = (
  event: APIGatewayProxyEvent
) => Promise<APIGatewayProxyResult>;

export type JudgeAgentHandler = (
  event: APIGatewayProxyEvent
) => Promise<APIGatewayProxyResult>;

// Bedrock client configuration
export interface BedrockConfig {
  region: string;
  modelId: string;
  maxTokens: number;
  temperature: number;
}

// Common response utilities
export interface LambdaResponse<T> {
  statusCode: number;
  headers: {
    'Content-Type': string;
    'Access-Control-Allow-Origin': string;
    'Access-Control-Allow-Methods': string;
    'Access-Control-Allow-Headers': string;
  };
  body: string;
}