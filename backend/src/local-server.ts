/**
 * Local development server for testing Lambda functions
 * 
 * Usage: npm run dev
 * 
 * This creates a simple Express server that mimics API Gateway
 * and routes requests to the Lambda handlers.
 */

import http from 'http';
import { handler as playerAgentHandler } from './functions/player-agent';
import { handler as judgeAgentHandler } from './functions/judge-agent';
import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';

const PORT = process.env.PORT || 3001;

// Mock API Gateway event
function createMockEvent(
  path: string,
  method: string,
  body: string | null,
  headers: Record<string, string>
): APIGatewayProxyEvent {
  return {
    body,
    headers,
    multiValueHeaders: {},
    httpMethod: method,
    isBase64Encoded: false,
    path,
    pathParameters: null,
    queryStringParameters: null,
    multiValueQueryStringParameters: null,
    stageVariables: null,
    requestContext: {
      accountId: 'local',
      apiId: 'local',
      authorizer: null,
      protocol: 'HTTP/1.1',
      httpMethod: method,
      identity: {
        accessKey: null,
        accountId: null,
        apiKey: null,
        apiKeyId: null,
        caller: null,
        clientCert: null,
        cognitoAuthenticationProvider: null,
        cognitoAuthenticationType: null,
        cognitoIdentityId: null,
        cognitoIdentityPoolId: null,
        principalOrgId: null,
        sourceIp: '127.0.0.1',
        user: null,
        userAgent: headers['user-agent'] || 'local-test',
        userArn: null,
      },
      path,
      stage: 'local',
      requestId: `local-${Date.now()}`,
      requestTimeEpoch: Date.now(),
      resourceId: 'local',
      resourcePath: path,
    },
    resource: path,
  };
}

// Mock Lambda context
function createMockContext(): Context {
  return {
    callbackWaitsForEmptyEventLoop: true,
    functionName: 'local-function',
    functionVersion: '$LATEST',
    invokedFunctionArn: 'arn:aws:lambda:local:000000000000:function:local-function',
    memoryLimitInMB: '512',
    awsRequestId: `local-${Date.now()}`,
    logGroupName: '/aws/lambda/local-function',
    logStreamName: 'local',
    getRemainingTimeInMillis: () => 30000,
    done: () => {},
    fail: () => {},
    succeed: () => {},
  };
}

// Route handlers
const routes: Record<string, (event: APIGatewayProxyEvent, context: Context) => Promise<APIGatewayProxyResult>> = {
  '/player-agent': playerAgentHandler,
  '/judge-agent': judgeAgentHandler,
};

// Create HTTP server
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  const path = url.pathname;
  const method = req.method || 'GET';

  // CORS headers for local development
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, X-Request-Id');

  // Handle preflight
  if (method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // Health check
  if (path === '/health' || path === '/') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', endpoints: Object.keys(routes) }));
    return;
  }

  // Find handler
  const handler = routes[path];
  if (!handler) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not Found', path }));
    return;
  }

  // Only allow POST for Lambda endpoints
  if (method !== 'POST') {
    res.writeHead(405, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Method Not Allowed' }));
    return;
  }

  // Read request body
  let body = '';
  for await (const chunk of req) {
    body += chunk;
  }

  // Convert headers
  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(req.headers)) {
    if (typeof value === 'string') {
      headers[key] = value;
    } else if (Array.isArray(value)) {
      headers[key] = value[0];
    }
  }

  try {
    console.log(`[${new Date().toISOString()}] ${method} ${path}`);
    console.log('Request body:', body);

    const event = createMockEvent(path, method, body, headers);
    const context = createMockContext();
    
    const result = await handler(event, context);

    console.log('Response:', result.statusCode, result.body?.substring(0, 200));

    // Send response with CORS headers
    res.writeHead(result.statusCode, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With, X-Request-Id',
      ...result.headers,
    });
    res.end(result.body);
  } catch (error) {
    console.error('Handler error:', error);
    res.writeHead(500, { 
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With, X-Request-Id',
    });
    res.end(JSON.stringify({ error: 'Internal Server Error' }));
  }
});

server.listen(PORT, () => {
  console.log(`
╔════════════════════════════════════════════════════════════╗
║     Magical Rhythm Backend - Local Development Server      ║
╠════════════════════════════════════════════════════════════╣
║  Server running at: http://localhost:${PORT}                   ║
║                                                            ║
║  Endpoints:                                                ║
║    POST /player-agent  - AI player word generation         ║
║    POST /judge-agent   - Word association validation       ║
║    GET  /health        - Health check                      ║
║                                                            ║
║  Note: Requires AWS credentials for Bedrock access         ║
║  Set AWS_PROFILE or AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY║
╚════════════════════════════════════════════════════════════╝
  `);
});
