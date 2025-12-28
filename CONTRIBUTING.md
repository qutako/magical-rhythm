# Contributing to Magical Rhythm Web

Thank you for your interest in contributing to Magical Rhythm Web! This document provides guidelines and instructions for contributing.

## Code of Conduct

By participating in this project, you agree to abide by our [Code of Conduct](CODE_OF_CONDUCT.md).

## How to Contribute

### Reporting Bugs

Before creating a bug report, please check existing issues to avoid duplicates.

When creating a bug report, include:
- A clear, descriptive title
- Steps to reproduce the issue
- Expected behavior vs actual behavior
- Screenshots if applicable
- Your environment (browser, OS, Node.js version)

### Suggesting Features

Feature suggestions are welcome! Please:
- Check existing issues and discussions first
- Provide a clear description of the feature
- Explain the use case and benefits
- Consider implementation complexity

### Pull Requests

1. **Fork the repository** and create your branch from `main`
2. **Install dependencies**:
   ```bash
   cd magical-rhythm-web
   npm install
   cd backend
   npm install
   ```
3. **Make your changes** following our coding standards
4. **Write tests** for new functionality
5. **Run tests** to ensure nothing is broken:
   ```bash
   # Frontend tests
   npm test -- --watchAll=false
   
   # Backend tests
   cd backend
   npm test -- --watchAll=false
   ```
6. **Update documentation** if needed
7. **Submit a pull request**

## Development Setup

### Prerequisites
- Node.js 24.x or later
- npm 10.x or later
- AWS CLI (for backend development)

### Local Development
```bash
# Clone your fork
git clone https://github.com/qutako/magical-rhythm-web.git
cd magical-rhythm-web

# Install frontend dependencies
npm install

# Start frontend development server
npm start

# In another terminal, for backend development
cd backend
npm install
npm run build
```

## Coding Standards

### TypeScript
- Use strict mode
- No `any` types (use proper typing)
- Export interfaces for public APIs
- Use meaningful variable and function names

### React Components
- Use function components with hooks
- Keep components focused and small
- Use TypeScript for props interfaces
- Follow the existing file structure

### Testing
- Write unit tests for new functions
- Write property-based tests for core logic
- Aim for meaningful coverage, not just high numbers
- Use descriptive test names

### Commits
Follow conventional commit format:
- `feat:` New features
- `fix:` Bug fixes
- `docs:` Documentation changes
- `test:` Test additions or changes
- `refactor:` Code refactoring
- `chore:` Maintenance tasks

Example: `feat: add player elimination animation`

### Code Style
- Use 2-space indentation
- Use single quotes for strings
- Add trailing commas in multi-line arrays/objects
- Keep lines under 100 characters when possible

## Project Structure

```
magical-rhythm-web/
├── src/                    # Frontend React code
│   ├── components/         # React components
│   ├── contexts/           # React Context providers
│   ├── hooks/              # Custom hooks
│   ├── services/           # API clients
│   ├── types/              # TypeScript interfaces
│   └── utils/              # Utility functions
├── backend/                # AWS Lambda backend
│   ├── src/
│   │   ├── functions/      # Lambda handlers
│   │   ├── types/          # Backend types
│   │   └── utils/          # Shared utilities
│   └── lib/                # CDK infrastructure
└── public/                 # Static assets
```

## Testing Guidelines

### Unit Tests
- Test individual functions and components
- Mock external dependencies
- Cover edge cases and error conditions

### Property-Based Tests
- Use fast-check for property testing
- Test invariants that should always hold
- Include the property number in test names:
  ```typescript
  test('Property 1: Game state invariant - ...', () => {
    // ...
  });
  ```

### Integration Tests
- Test component interactions
- Test API client behavior
- Use React Testing Library

## Questions?

Feel free to open an issue for questions or join discussions in existing issues.

Thank you for contributing! 🎵
