#!/bin/bash

# =============================================================================
# Magical Rhythm Web - Full Stack Deployment Script
# =============================================================================
# This script automates the deployment of both backend (AWS CDK) and frontend
# (React) components, automatically injecting the API URL into the frontend build.
#
# Usage:
#   ./deploy.sh                    # Deploy both backend and frontend
#   ./deploy.sh --backend-only     # Deploy only the backend
#   ./deploy.sh --frontend-only    # Build frontend only (requires API_URL)
#   ./deploy.sh --help             # Show help
#
# Environment Variables:
#   ALLOWED_ORIGINS      - Comma-separated list of allowed CORS origins
#   PRODUCTION_ORIGIN    - Primary production domain
#   S3_BUCKET            - S3 bucket name for frontend deployment (optional)
#   CLOUDFRONT_DIST_ID   - CloudFront distribution ID for cache invalidation (optional)
# =============================================================================

set -e  # Exit on error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Script directory
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="${SCRIPT_DIR}/backend"
FRONTEND_DIR="${SCRIPT_DIR}"

# Default values
DEPLOY_BACKEND=true
DEPLOY_FRONTEND=true
API_URL=""

# =============================================================================
# Helper Functions
# =============================================================================

print_header() {
    echo -e "\n${BLUE}============================================${NC}"
    echo -e "${BLUE}$1${NC}"
    echo -e "${BLUE}============================================${NC}\n"
}

print_success() {
    echo -e "${GREEN}✓ $1${NC}"
}

print_warning() {
    echo -e "${YELLOW}⚠ $1${NC}"
}

print_error() {
    echo -e "${RED}✗ $1${NC}"
}

print_info() {
    echo -e "${BLUE}ℹ $1${NC}"
}

show_help() {
    echo "Magical Rhythm Web - Deployment Script"
    echo ""
    echo "Usage: ./deploy.sh [OPTIONS]"
    echo ""
    echo "Options:"
    echo "  --backend-only     Deploy only the backend (CDK)"
    echo "  --frontend-only    Build frontend only (requires REACT_APP_API_URL env var)"
    echo "  --api-url URL      Specify API URL for frontend build"
    echo "  --s3-deploy        Deploy frontend to S3 (requires S3_BUCKET env var)"
    echo "  --help             Show this help message"
    echo ""
    echo "Environment Variables:"
    echo "  ALLOWED_ORIGINS      Comma-separated CORS origins (required for backend)"
    echo "  PRODUCTION_ORIGIN    Primary production domain"
    echo "  S3_BUCKET            S3 bucket for frontend deployment"
    echo "  CLOUDFRONT_DIST_ID   CloudFront distribution ID for cache invalidation"
    echo "  REACT_APP_API_URL    API URL (auto-detected from CDK output if not set)"
    echo ""
    echo "Examples:"
    echo "  # Full deployment"
    echo "  ALLOWED_ORIGINS=https://example.com ./deploy.sh"
    echo ""
    echo "  # Backend only"
    echo "  ALLOWED_ORIGINS=https://example.com ./deploy.sh --backend-only"
    echo ""
    echo "  # Frontend only with specific API URL"
    echo "  ./deploy.sh --frontend-only --api-url https://api.example.com/prod"
    echo ""
    echo "  # Full deployment with S3 frontend hosting"
    echo "  ALLOWED_ORIGINS=https://example.com S3_BUCKET=my-bucket ./deploy.sh --s3-deploy"
}

check_prerequisites() {
    print_header "Checking Prerequisites"
    
    local missing_deps=()
    
    # Check Node.js
    if ! command -v node &> /dev/null; then
        missing_deps+=("node")
    else
        print_success "Node.js $(node --version)"
    fi
    
    # Check npm
    if ! command -v npm &> /dev/null; then
        missing_deps+=("npm")
    else
        print_success "npm $(npm --version)"
    fi
    
    # Check AWS CLI
    if ! command -v aws &> /dev/null; then
        missing_deps+=("aws-cli")
    else
        print_success "AWS CLI $(aws --version | cut -d' ' -f1)"
    fi
    
    # Check CDK (for backend deployment)
    if [ "$DEPLOY_BACKEND" = true ]; then
        if ! command -v cdk &> /dev/null; then
            print_warning "AWS CDK not found globally, will use npx"
        else
            print_success "AWS CDK $(cdk --version)"
        fi
    fi
    
    # Check AWS credentials
    if ! aws sts get-caller-identity &> /dev/null; then
        print_error "AWS credentials not configured or invalid"
        echo "Please run 'aws configure' or set AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY"
        exit 1
    else
        print_success "AWS credentials configured"
    fi
    
    if [ ${#missing_deps[@]} -ne 0 ]; then
        print_error "Missing dependencies: ${missing_deps[*]}"
        exit 1
    fi
}

# =============================================================================
# Backend Deployment
# =============================================================================

deploy_backend() {
    print_header "Deploying Backend (AWS CDK)"
    
    cd "${BACKEND_DIR}"
    
    # Install dependencies
    print_info "Installing backend dependencies..."
    npm ci
    
    # Build TypeScript
    print_info "Building TypeScript..."
    npm run build
    
    # Run build script for Lambda packages
    print_info "Preparing Lambda deployment packages..."
    chmod +x build.sh
    ./build.sh
    
    # Deploy with CDK
    print_info "Deploying CDK stack..."
    
    # Use npx if cdk is not installed globally
    CDK_CMD="cdk"
    if ! command -v cdk &> /dev/null; then
        CDK_CMD="npx cdk"
    fi
    
    # Deploy and capture output
    DEPLOY_OUTPUT=$($CDK_CMD deploy --require-approval never --outputs-file cdk-outputs.json 2>&1 | tee /dev/tty)
    
    # Extract API URL from CDK outputs
    if [ -f "cdk-outputs.json" ]; then
        API_URL=$(cat cdk-outputs.json | grep -o '"ApiUrl": "[^"]*"' | cut -d'"' -f4)
        if [ -n "$API_URL" ]; then
            print_success "Backend deployed successfully!"
            print_info "API URL: ${API_URL}"
            
            # Export for frontend build
            export REACT_APP_API_URL="${API_URL}"
        else
            print_warning "Could not extract API URL from CDK outputs"
        fi
    else
        print_warning "CDK outputs file not found"
    fi
    
    cd "${SCRIPT_DIR}"
}

# =============================================================================
# Frontend Build & Deployment
# =============================================================================

build_frontend() {
    print_header "Building Frontend"
    
    cd "${FRONTEND_DIR}"
    
    # Check if API URL is set
    if [ -z "$REACT_APP_API_URL" ] && [ -z "$API_URL" ]; then
        print_error "REACT_APP_API_URL is not set"
        echo "Please either:"
        echo "  1. Deploy the backend first (./deploy.sh)"
        echo "  2. Set REACT_APP_API_URL environment variable"
        echo "  3. Use --api-url option"
        exit 1
    fi
    
    # Use API_URL if REACT_APP_API_URL is not set
    if [ -z "$REACT_APP_API_URL" ]; then
        export REACT_APP_API_URL="${API_URL}"
    fi
    
    print_info "Using API URL: ${REACT_APP_API_URL}"
    
    # Install dependencies
    print_info "Installing frontend dependencies..."
    npm ci
    
    # Build production bundle
    print_info "Building production bundle..."
    npm run build
    
    print_success "Frontend built successfully!"
    print_info "Build output: ${FRONTEND_DIR}/build"
    
    cd "${SCRIPT_DIR}"
}

deploy_frontend_s3() {
    print_header "Deploying Frontend to S3"
    
    if [ -z "$S3_BUCKET" ]; then
        print_error "S3_BUCKET environment variable is not set"
        exit 1
    fi
    
    # Check if build directory exists
    if [ ! -d "${FRONTEND_DIR}/build" ]; then
        print_error "Build directory not found. Run build first."
        exit 1
    fi
    
    print_info "Uploading to s3://${S3_BUCKET}..."
    
    # Sync build directory to S3
    aws s3 sync "${FRONTEND_DIR}/build" "s3://${S3_BUCKET}" \
        --delete \
        --cache-control "public, max-age=31536000" \
        --exclude "index.html" \
        --exclude "*.json"
    
    # Upload index.html and JSON files with no-cache
    aws s3 cp "${FRONTEND_DIR}/build/index.html" "s3://${S3_BUCKET}/index.html" \
        --cache-control "no-cache, no-store, must-revalidate"
    
    # Upload manifest and other JSON files
    find "${FRONTEND_DIR}/build" -name "*.json" -exec aws s3 cp {} "s3://${S3_BUCKET}/" \
        --cache-control "no-cache, no-store, must-revalidate" \;
    
    print_success "Frontend deployed to S3!"
    
    # Invalidate CloudFront cache if distribution ID is provided
    if [ -n "$CLOUDFRONT_DIST_ID" ]; then
        print_info "Invalidating CloudFront cache..."
        aws cloudfront create-invalidation \
            --distribution-id "${CLOUDFRONT_DIST_ID}" \
            --paths "/*" > /dev/null
        print_success "CloudFront cache invalidated!"
    fi
}

# =============================================================================
# Main Script
# =============================================================================

# Parse command line arguments
S3_DEPLOY=false

while [[ $# -gt 0 ]]; do
    case $1 in
        --backend-only)
            DEPLOY_FRONTEND=false
            shift
            ;;
        --frontend-only)
            DEPLOY_BACKEND=false
            shift
            ;;
        --api-url)
            API_URL="$2"
            export REACT_APP_API_URL="$2"
            shift 2
            ;;
        --s3-deploy)
            S3_DEPLOY=true
            shift
            ;;
        --help)
            show_help
            exit 0
            ;;
        *)
            print_error "Unknown option: $1"
            show_help
            exit 1
            ;;
    esac
done

# Main execution
print_header "Magical Rhythm Web - Deployment"
echo "Backend deployment: $([ "$DEPLOY_BACKEND" = true ] && echo "Yes" || echo "No")"
echo "Frontend deployment: $([ "$DEPLOY_FRONTEND" = true ] && echo "Yes" || echo "No")"
echo "S3 deployment: $([ "$S3_DEPLOY" = true ] && echo "Yes" || echo "No")"

check_prerequisites

# Deploy backend
if [ "$DEPLOY_BACKEND" = true ]; then
    # Check required environment variables for backend
    if [ -z "$ALLOWED_ORIGINS" ]; then
        print_warning "ALLOWED_ORIGINS not set, using default (http://localhost:3000)"
    fi
    
    deploy_backend
fi

# Build and optionally deploy frontend
if [ "$DEPLOY_FRONTEND" = true ]; then
    build_frontend
    
    if [ "$S3_DEPLOY" = true ]; then
        deploy_frontend_s3
    fi
fi

# Summary
print_header "Deployment Complete!"

if [ "$DEPLOY_BACKEND" = true ] && [ -n "$API_URL" ]; then
    echo -e "API URL: ${GREEN}${API_URL}${NC}"
fi

if [ "$DEPLOY_FRONTEND" = true ]; then
    echo -e "Frontend build: ${GREEN}${FRONTEND_DIR}/build${NC}"
    
    if [ "$S3_DEPLOY" = true ]; then
        echo -e "S3 Bucket: ${GREEN}s3://${S3_BUCKET}${NC}"
    fi
fi

echo ""
print_info "Next steps:"
if [ "$DEPLOY_FRONTEND" = true ] && [ "$S3_DEPLOY" = false ]; then
    echo "  - Deploy the 'build' directory to your hosting service"
    echo "  - Or run with --s3-deploy to deploy to S3"
fi
if [ "$DEPLOY_BACKEND" = true ]; then
    echo "  - Update ALLOWED_ORIGINS with your frontend domain and redeploy backend"
fi
