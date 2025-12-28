/**
 * Validation utilities for Lambda functions
 * Implements secure input validation with XSS prevention
 */

// Characters that could be used for injection attacks
const DANGEROUS_PATTERNS = [
  /<script/i,
  /javascript:/i,
  /on\w+\s*=/i, // onclick=, onerror=, etc.
  /data:/i,
  /vbscript:/i,
  /<iframe/i,
  /<object/i,
  /<embed/i,
  /&#/,  // HTML entities
  /%3C/i, // URL encoded <
  /%3E/i, // URL encoded >
];

export interface ValidationResult {
  isValid: boolean;
  error?: string;
}

/**
 * Check if input contains potentially dangerous patterns
 */
export function containsDangerousPatterns(input: string): boolean {
  return DANGEROUS_PATTERNS.some(pattern => pattern.test(input));
}

/**
 * Sanitize string input by removing potentially dangerous characters
 */
export function sanitizeString(input: string): string {
  if (typeof input !== 'string') {
    return '';
  }
  
  return input
    .replace(/[<>]/g, '') // Remove angle brackets
    .replace(/['"]/g, '') // Remove quotes
    .replace(/[\x00-\x1F\x7F]/g, '') // Remove control characters
    .trim();
}

/**
 * Validate request body exists and is valid JSON
 */
export function validateRequestBody(body: string | null): ValidationResult {
  if (!body) {
    return { isValid: false, error: 'Request body is required' };
  }
  
  // Check for excessively large payloads (DoS prevention)
  if (body.length > 10000) {
    return { isValid: false, error: 'Request body too large' };
  }
  
  try {
    JSON.parse(body);
    return { isValid: true };
  } catch (error) {
    return { isValid: false, error: 'Invalid JSON in request body' };
  }
}

/**
 * Validate required fields in an object
 */
export function validateRequiredFields(
  obj: any, 
  requiredFields: string[]
): ValidationResult {
  for (const field of requiredFields) {
    if (!(field in obj) || obj[field] === null || obj[field] === undefined) {
      return { isValid: false, error: `Missing required field: ${field}` };
    }
  }
  return { isValid: true };
}

/**
 * Validate string field with security checks
 */
export function validateStringField(
  value: any, 
  fieldName: string, 
  minLength: number = 1, 
  maxLength: number = 100 // Reduced default max length for security
): ValidationResult {
  if (typeof value !== 'string') {
    return { isValid: false, error: `${fieldName} must be a string` };
  }
  
  // Check for dangerous patterns
  if (containsDangerousPatterns(value)) {
    return { isValid: false, error: `${fieldName} contains invalid characters` };
  }
  
  const trimmed = value.trim();
  
  if (trimmed.length < minLength) {
    return { isValid: false, error: `${fieldName} must be at least ${minLength} characters` };
  }
  
  if (trimmed.length > maxLength) {
    return { isValid: false, error: `${fieldName} must be no more than ${maxLength} characters` };
  }
  
  return { isValid: true };
}

/**
 * Validate number field
 */
export function validateNumberField(
  value: any, 
  fieldName: string, 
  min?: number, 
  max?: number
): ValidationResult {
  if (typeof value !== 'number' || isNaN(value) || !isFinite(value)) {
    return { isValid: false, error: `${fieldName} must be a valid number` };
  }
  
  if (min !== undefined && value < min) {
    return { isValid: false, error: `${fieldName} must be at least ${min}` };
  }
  
  if (max !== undefined && value > max) {
    return { isValid: false, error: `${fieldName} must be no more than ${max}` };
  }
  
  return { isValid: true };
}

/**
 * Validate array field with security checks
 */
export function validateArrayField(
  value: any, 
  fieldName: string, 
  minLength: number = 0, 
  maxLength: number = 100 // Reduced default max length for security
): ValidationResult {
  if (!Array.isArray(value)) {
    return { isValid: false, error: `${fieldName} must be an array` };
  }
  
  if (value.length < minLength) {
    return { isValid: false, error: `${fieldName} must have at least ${minLength} items` };
  }
  
  if (value.length > maxLength) {
    return { isValid: false, error: `${fieldName} must have no more than ${maxLength} items` };
  }
  
  return { isValid: true };
}

/**
 * Validate word input specifically for the game
 * Allows Japanese characters, English letters, and numbers
 */
export function validateWordInput(word: string): ValidationResult {
  if (typeof word !== 'string') {
    return { isValid: false, error: 'Word must be a string' };
  }
  
  const trimmed = word.trim();
  
  if (trimmed.length === 0) {
    return { isValid: false, error: 'Word cannot be empty' };
  }
  
  if (trimmed.length > 100) {
    return { isValid: false, error: 'Word is too long (max 100 characters)' };
  }
  
  // Check for dangerous patterns
  if (containsDangerousPatterns(trimmed)) {
    return { isValid: false, error: 'Word contains invalid characters' };
  }
  
  // Allow only safe characters: letters (including Japanese), numbers, spaces
  // Hiragana: \u3040-\u309F
  // Katakana: \u30A0-\u30FF
  // Kanji: \u4E00-\u9FAF
  // Latin letters and numbers: a-zA-Z0-9
  const safeWordPattern = /^[a-zA-Z0-9\s\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]+$/;
  
  if (!safeWordPattern.test(trimmed)) {
    return { isValid: false, error: 'Word contains invalid characters' };
  }
  
  return { isValid: true };
}