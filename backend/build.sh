#!/bin/bash

# Build script for AWS Lambda backend

echo "Building Magical Rhythm Backend..."

# Clean previous build
rm -rf dist/

# Compile TypeScript
echo "Compiling TypeScript..."
npx tsc

# Copy package.json to each function directory for Lambda deployment
echo "Preparing Lambda deployment packages..."
mkdir -p dist/functions/player-agent
mkdir -p dist/functions/judge-agent

# Create minimal package.json for each function
cat > dist/functions/player-agent/package.json << EOF
{
  "name": "player-agent",
  "version": "1.0.0",
  "main": "index.js",
  "dependencies": {
    "@aws-sdk/client-bedrock-runtime": "^3.0.0"
  }
}
EOF

cat > dist/functions/judge-agent/package.json << EOF
{
  "name": "judge-agent", 
  "version": "1.0.0",
  "main": "index.js",
  "dependencies": {
    "@aws-sdk/client-bedrock-runtime": "^3.0.0"
  }
}
EOF

echo "Build complete!"
echo "Run 'sam deploy' to deploy to AWS"