import { APIGatewayProxyResult } from 'aws-lambda';

// Allowed origins for CORS - configure based on environment
const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS 
  ? process.env.ALLOWED_ORIGINS.split(',') 
  : ['http://localhost:3000', 'http://localhost:3001'];

// Production origin (set via environment variable)
const PRODUCTION_ORIGIN = process.env.PRODUCTION_ORIGIN || '';

/**
 * Get allowed origin for CORS based on request origin
 */
function getAllowedOrigin(requestOrigin?: string): string {
  // In local development, allow all origins
  if (process.env.NODE_ENV !== 'production') {
    return '*';
  }
  
  // In production, use specific origin
  if (PRODUCTION_ORIGIN) {
    return PRODUCTION_ORIGIN;
  }
  
  // Check if request origin is in allowed list
  if (requestOrigin && ALLOWED_ORIGINS.includes(requestOrigin)) {
    return requestOrigin;
  }
  
  // Default to first allowed origin
  return ALLOWED_ORIGINS[0] || 'http://localhost:3000';
}

/**
 * Security headers to include in all responses
 */
function getSecurityHeaders(origin?: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': getAllowedOrigin(origin),
    'Access-Control-Allow-Headers': 'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token,X-Request-Id',
    'Access-Control-Allow-Methods': 'POST,OPTIONS',
    'Access-Control-Max-Age': '600', // Cache preflight for 10 minutes
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'X-XSS-Protection': '1; mode=block',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'Pragma': 'no-cache'
  };
}

/**
 * Create a successful API Gateway response with security headers
 */
export function createResponse(
  statusCode: number, 
  body: any, 
  requestOrigin?: string
): APIGatewayProxyResult {
  return {
    statusCode,
    headers: getSecurityHeaders(requestOrigin),
    body: JSON.stringify(body)
  };
}

/**
 * Create an error API Gateway response
 * Note: Error messages are sanitized to prevent information leakage
 */
export function createErrorResponse(
  statusCode: number, 
  message: string, 
  requestOrigin?: string
): APIGatewayProxyResult {
  // Sanitize error message to prevent information leakage
  const sanitizedMessage = sanitizeErrorMessage(message, statusCode);
  
  return createResponse(statusCode, {
    success: false,
    error: sanitizedMessage,
    timestamp: new Date().toISOString()
  }, requestOrigin);
}

/**
 * Sanitize error messages to prevent information leakage
 */
function sanitizeErrorMessage(message: string, statusCode: number): string {
  // For server errors (5xx), return generic message
  if (statusCode >= 500) {
    return 'An internal error occurred. Please try again later.';
  }
  
  // For client errors, return sanitized message
  // Remove any potential stack traces or internal paths
  const sanitized = message
    .replace(/at\s+.*\(.*:\d+:\d+\)/g, '') // Remove stack trace lines
    .replace(/\/[^\s]+\.(ts|js)/g, '') // Remove file paths
    .replace(/Error:\s*/gi, '') // Remove "Error:" prefix
    .trim();
  
  // Limit message length
  return sanitized.substring(0, 200);
}

/**
 * Create a CORS preflight response with security headers
 */
export function createCorsResponse(requestOrigin?: string): APIGatewayProxyResult {
  return {
    statusCode: 200,
    headers: getSecurityHeaders(requestOrigin),
    body: ''
  };
}