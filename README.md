# Magical Rhythm Web 🎵

![Status](https://img.shields.io/badge/Status-Experimental-red)
[![CI](https://github.com/qutako/magical-rhythm-web/actions/workflows/ci.yml/badge.svg)](https://github.com/qutako/magical-rhythm-web/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node.js Version](https://img.shields.io/badge/node-%3E%3D24.0.0-brightgreen)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue)](https://www.typescriptlang.org/)

A web-based implementation of a rhythm word association game with AI players powered by Amazon Bedrock.

![Game Screenshot](docs/screenshot.png) <!-- Add a screenshot later -->

## ⚠️ Experimental / PoC

**Note**
This is a Proof of Concept (PoC) or experimental code. It is not intended for production use and comes with no warranty.

## 🎮 Overview

Players take turns saying words that are associated with the previous word, following a rhythmic pattern:

```
"マジカル" → "リズム" → "{Previous Word}" → "と言ったら" → "{Current Word}"
```

The game continues until only one player remains. Players are eliminated if they:
- Fail to respond within the time limit
- Say a word that isn't associated with the previous word

## ✨ Features

- **2-4 Player Support**: Mix of human and AI players
- **Three AI Personas**: 
  - 🤓 ガリ勉くん (Studious) - Academic associations
  - 💅 ギャルちゃん (Gal) - Trendy, casual associations  
  - 👴 おじさん (Old Man) - Traditional, nostalgic associations
- **Rhythm Animation**: 60-80 BPM synchronized text animations
- **Real-time Validation**: AI-powered word association judgment
- **Responsive Design**: Works on desktop and mobile

## 🚀 Quick Start

### Prerequisites
- Node.js 24.x or later
- npm 10.x or later
- AWS account (for backend deployment)

### Clone and Run Locally

```bash
# Clone the repository
git clone https://github.com/qutako/magical-rhythm-web.git
cd magical-rhythm-web

# Install frontend dependencies
npm install

# Start development server
npm start
```

The app will open at http://localhost:3000

### Run Tests

```bash
# Frontend tests
npm test -- --watchAll=false

# Backend tests
cd backend && npm test -- --watchAll=false
```

### Local Development (Full Stack)

Run both frontend and backend locally:

```bash
# Terminal 1: Start backend (requires AWS credentials for Bedrock)
cd backend
npm run dev

# Terminal 2: Start frontend
cd magical-rhythm-web
npm start
```

The frontend will connect to `http://localhost:3001` by default.

## 📁 Project Structure

```
magical-rhythm-web/
├── src/                          # React frontend source
│   ├── components/               # React components
│   ├── contexts/                 # React Context providers
│   ├── services/                 # API client and services
│   ├── hooks/                    # Custom React hooks
│   ├── types/                    # TypeScript interfaces
│   └── utils/                    # Utility functions
├── backend/                      # AWS Lambda backend
│   ├── src/
│   │   ├── functions/            # Lambda handlers
│   │   ├── types/                # Backend types
│   │   └── utils/                # Shared utilities
│   └── lib/                      # CDK infrastructure
├── public/                       # Static assets
└── .github/                      # GitHub templates and workflows
```

## 🛠️ Technology Stack

| Category | Technologies |
|----------|-------------|
| Frontend | React 19, TypeScript, CSS Animations |
| Backend | AWS Lambda (Node.js 24.x), Amazon Bedrock (Nova 2 Lite) |
| Infrastructure | AWS CDK, API Gateway, SQS |
| Testing | Jest, React Testing Library, fast-check (property-based) |
| CI/CD | GitHub Actions |

## 📖 Documentation

- [Development Setup](#development-setup)
- [Deployment Guide](#deployment)
- [Contributing Guidelines](CONTRIBUTING.md)
- [Security Policy](SECURITY.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)

## 🔧 Development Setup

### Frontend Development

```bash
cd magical-rhythm-web
npm install
npm start          # Start dev server
npm test           # Run tests
npm run build      # Production build
```

### Backend Development

```bash
cd magical-rhythm-web/backend
npm install
npm run build      # Compile TypeScript
npm test           # Run tests
```

### Environment Variables

The frontend uses environment variables for configuration. For local development, the API URL defaults to `http://localhost:3001` (see `src/services/api.ts`).

```bash
# .env.development / .env.production
REACT_APP_ENVIRONMENT=development  # or production
REACT_APP_GAME_BPM=70              # Animation BPM (60-80)
REACT_APP_TURN_TIME_LIMIT=2000     # Turn time limit in ms

# Set API URL at build time for production:
REACT_APP_API_URL=https://your-api-gateway-url.amazonaws.com/prod npm run build
```

## 🚢 Deployment

### Automated Deployment (Recommended)

Use the included deploy script for automated full-stack deployment:

```bash
# First time setup
npm install -g aws-cdk
cdk bootstrap aws://ACCOUNT_ID/REGION

# Full deployment (backend + frontend build)
ALLOWED_ORIGINS=https://your-domain.com ./deploy.sh

# With S3 frontend deployment
ALLOWED_ORIGINS=https://your-domain.com S3_BUCKET=your-bucket ./deploy.sh --s3-deploy
```

The script automatically:
1. Deploys the backend with CDK
2. Captures the API URL from CDK output
3. Builds the frontend with the API URL injected
4. Optionally deploys to S3 with CloudFront cache invalidation

### Manual Deployment

See [full deployment guide](#deployment) in the documentation below.

## 🧪 Testing

```bash
# Run all tests
npm test -- --watchAll=false

# With coverage
npm test -- --coverage --watchAll=false

# Backend tests
cd backend && npm test -- --watchAll=false
```

The project uses:
- **Unit tests** for components and utilities
- **Property-based tests** (fast-check) for game logic invariants
- **Integration tests** for component interactions

## 🔒 Security

- Restrictive CORS (no wildcards in production)
- Input validation with XSS prevention
- Rate limiting (100 req/s per client)
- Security headers (X-Frame-Options, HSTS, etc.)
- Sanitized error responses

See [SECURITY.md](SECURITY.md) for vulnerability reporting.

## 🤝 Contributing

Contributions are welcome! Please read our [Contributing Guidelines](CONTRIBUTING.md) first.

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'feat: add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🙏 Acknowledgments

- Inspired by classic Japanese rhythm word association games
- Powered by [Amazon Bedrock](https://aws.amazon.com/bedrock/) and Amazon Nova AI
- Built with [React](https://react.dev/) and [AWS CDK](https://aws.amazon.com/cdk/)

## ⚠️ Disclaimer

This project is an **unofficial fan-made creation** developed solely for **educational and personal portfolio purposes**. It is intended as a tribute and homage to classic Japanese rhythm word association games "マジカルバナナ".

**Please note:**

- This project is **not affiliated with, endorsed by, or connected to** any original broadcasters, production companies, or rights holders.
- All game mechanics have been **independently recreated** as an homage. **No original assets** (including audio, video, images, or other copyrighted materials) from any TV show are used in this project.
- All **copyrights, trademarks, and intellectual property rights** for original shows belong to their respective owners.
- This project is provided "as is" for non-commercial use only.

If you are a rights holder and have concerns about this project, please contact the repository owner.

---


## 📚 Full Documentation

<details>
<summary><strong>Environment Variables Reference</strong></summary>

### Frontend (.env.development / .env.production)
```bash
REACT_APP_ENVIRONMENT=development        # or production
REACT_APP_GAME_BPM=70                    # Animation BPM (60-80)
REACT_APP_TURN_TIME_LIMIT=2000           # Turn time limit in ms
```

### Frontend API URL (Build-time)
```bash
# Set at build time, not in .env files
# Default: http://localhost:3001 (for development)
REACT_APP_API_URL=https://your-api-gateway-url.amazonaws.com/prod npm run build
```

### Backend (Lambda Environment)
```bash
BEDROCK_REGION=us-east-1
BEDROCK_MODEL_ID=amazon.nova-lite-v1:0
ALLOWED_ORIGINS=https://your-domain.com  # Comma-separated list
PRODUCTION_ORIGIN=https://your-domain.com
NODE_ENV=production
```
</details>

<details>
<summary><strong>Full Deployment Guide</strong></summary>

### Prerequisites

1. **AWS Account** with permissions for:
   - Lambda
   - API Gateway
   - Bedrock (Nova model access)
   - SQS
   - CloudWatch
   - IAM

2. **Enable Bedrock Model Access**:
   - Go to AWS Console → Amazon Bedrock → Model access
   - Request access to `amazon.nova-lite-v1:0`
   - Wait for approval

3. **Install AWS CDK**:
   ```bash
   npm install -g aws-cdk
   ```

### Option A: Automated Deployment (Recommended)

The `deploy.sh` script automates the entire deployment process:

```bash
cd magical-rhythm-web

# Bootstrap CDK (first time only)
cd backend && cdk bootstrap aws://ACCOUNT_ID/REGION && cd ..

# Full deployment
ALLOWED_ORIGINS=https://your-frontend-domain.com ./deploy.sh

# With S3 frontend deployment
ALLOWED_ORIGINS=https://your-frontend-domain.com \
S3_BUCKET=your-bucket-name \
CLOUDFRONT_DIST_ID=your-distribution-id \
./deploy.sh --s3-deploy
```

**Deploy Script Options:**
```bash
./deploy.sh                    # Deploy both backend and frontend
./deploy.sh --backend-only     # Deploy only the backend
./deploy.sh --frontend-only    # Build frontend only (requires --api-url)
./deploy.sh --api-url URL      # Specify API URL for frontend build
./deploy.sh --s3-deploy        # Deploy frontend to S3
./deploy.sh --help             # Show help
```

### Option B: Manual Deployment

#### Step 1: Deploy Backend

```bash
cd magical-rhythm-web/backend

# Install dependencies
npm install

# Build TypeScript
npm run build

# Set environment variables for deployment
export ALLOWED_ORIGINS=https://your-frontend-domain.com
export PRODUCTION_ORIGIN=https://your-frontend-domain.com
export NODE_ENV=production

# Deploy the stack
cdk deploy

# Note the API URL from the output:
# MagicalRhythmStack.ApiUrl = https://xxxxxxxxxx.execute-api.region.amazonaws.com/prod/
```

#### Step 2: Build and Deploy Frontend

```bash
cd magical-rhythm-web

# Build production bundle with API URL from Step 1
REACT_APP_API_URL=https://xxxxxxxxxx.execute-api.region.amazonaws.com/prod npm run build

# Deploy to your hosting service (examples below)
```

#### Frontend Hosting Options

**AWS S3 + CloudFront:**
```bash
# Create S3 bucket
aws s3 mb s3://magical-rhythm-web-frontend

# Enable static website hosting
aws s3 website s3://magical-rhythm-web-frontend --index-document index.html --error-document index.html

# Upload build files
aws s3 sync build/ s3://magical-rhythm-web-frontend --delete

# Create CloudFront distribution (recommended for HTTPS)
# Use AWS Console or CDK for CloudFront setup
```

**AWS Amplify:**
```bash
# Install Amplify CLI
npm install -g @aws-amplify/cli

# Initialize Amplify
amplify init

# Add hosting
amplify add hosting

# Publish
amplify publish
```

**Vercel/Netlify:**
Simply connect your repository and configure:
- Build command: `npm run build`
- Output directory: `build`
- Environment variables: Add all `REACT_APP_*` variables

### Step 3: Update CORS Configuration

After deploying the frontend, update the backend CORS settings:

```bash
cd magical-rhythm-web/backend

# Update environment variables with your frontend URL
export ALLOWED_ORIGINS=https://your-actual-frontend-url.com
export PRODUCTION_ORIGIN=https://your-actual-frontend-url.com

# Redeploy
cdk deploy
```

### Verification

1. Open your frontend URL in a browser
2. Start a new game with 2-4 players
3. Verify AI players respond within 2 seconds
4. Check browser console for any CORS or API errors
</details>

<details>
<summary><strong>Monitoring & Troubleshooting</strong></summary>

### CloudWatch Alarms

The deployment creates the following alarms:
- **PlayerAgentErrorAlarm**: Triggers if >5 errors in 5 minutes
- **JudgeAgentErrorAlarm**: Triggers if >5 errors in 5 minutes
- **PlayerAgentLatencyAlarm**: Triggers if avg latency >2s
- **JudgeAgentLatencyAlarm**: Triggers if avg latency >1.5s

### Common Issues

**CORS Errors**
- Ensure `ALLOWED_ORIGINS` includes your frontend domain
- Check that the domain includes the protocol (https://)

**Bedrock Timeout**
- Verify Bedrock model access is enabled in your region
- Check Lambda timeout settings (should be 3s)

**Rate Limiting**
- Default: 100 requests/second per client
- Adjust in CDK stack if needed

### Logs

```bash
# View Lambda logs
aws logs tail /aws/lambda/MagicalRhythmStack-PlayerAgentFunction --follow
aws logs tail /aws/lambda/MagicalRhythmStack-JudgeAgentFunction --follow
```
</details>

<details>
<summary><strong>Property-Based Testing</strong></summary>

The project uses fast-check for property-based testing to verify:

- **Game state invariants**: Active players = non-eliminated players
- **Turn order consistency**: Cycles through active players correctly
- **Animation timing**: Stays within 60-80 BPM
- **Input validation**: Rejects invalid/malicious inputs
- **AI response structure**: Always returns expected format

Example property test:
```typescript
test('Property 1: Game Setup Validation', () => {
  fc.assert(fc.property(
    fc.integer({ min: 2, max: 4 }),
    fc.array(playerArbitrary, { minLength: 1, maxLength: 4 }),
    (totalPlayers, humanPlayers) => {
      const result = validateGameSetup(totalPlayers, humanPlayers);
      // Properties that must always hold...
    }
  ), { numRuns: 100 });
});
```
</details>

---

<p align="center">
  Made with ❤️ and 🎵
</p>
