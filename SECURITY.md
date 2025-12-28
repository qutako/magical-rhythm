# Security Policy

## Supported Versions

| Version | Supported          |
| ------- | ------------------ |
| 1.x.x   | :white_check_mark: |

## Reporting a Vulnerability

We take security seriously. If you discover a security vulnerability, please report it responsibly.

### How to Report

**Please do NOT report security vulnerabilities through public GitHub issues.**

Instead, please report them via email or through GitHub's private vulnerability reporting feature.

When reporting, please include:

1. **Description**: A clear description of the vulnerability
2. **Steps to Reproduce**: Detailed steps to reproduce the issue
3. **Impact**: The potential impact of the vulnerability
4. **Affected Components**: Which parts of the codebase are affected
5. **Suggested Fix**: If you have one, a suggested remediation

### What to Expect

- **Acknowledgment**: We will acknowledge receipt within 48 hours
- **Initial Assessment**: We will provide an initial assessment within 7 days
- **Resolution Timeline**: We aim to resolve critical issues within 30 days
- **Credit**: We will credit reporters in our release notes (unless you prefer anonymity)

## Security Measures

This project implements the following security measures:

### Input Validation
- All user inputs are validated and sanitized
- XSS prevention patterns are checked
- Input length limits are enforced
- Dangerous characters are filtered

### API Security
- CORS is configured for specific origins only (no wildcards in production)
- Rate limiting is implemented (100 requests/second per client)
- Request body size limits prevent DoS attacks
- API Gateway request validation is enabled

### Security Headers
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `X-XSS-Protection: 1; mode=block`
- `Strict-Transport-Security` (HSTS)
- `Cache-Control: no-store`

### Error Handling
- Sensitive information is redacted from error responses
- Stack traces are not exposed to clients
- Server errors return generic messages

### Infrastructure
- AWS Lambda functions run with least-privilege IAM roles
- Dead Letter Queues capture failed requests for analysis
- CloudWatch alarms monitor for anomalies

## Best Practices for Deployment

When deploying this application:

1. **Environment Variables**: Never commit secrets to the repository
2. **CORS Configuration**: Set `ALLOWED_ORIGINS` to your specific domain
3. **HTTPS**: Always use HTTPS in production
4. **AWS Credentials**: Use IAM roles, not access keys
5. **Bedrock Access**: Enable only the required model
6. **Monitoring**: Set up CloudWatch alarms for security events

## Known Limitations

- Rate limiting is based on client IP, which can be spoofed behind proxies
- The application trusts the `X-Forwarded-For` header from API Gateway

## Security Updates

Security updates will be released as patch versions. We recommend:
- Enabling GitHub Dependabot alerts
- Regularly updating dependencies
- Monitoring the repository for security advisories

## Contact

For security concerns, please use responsible disclosure practices.

Thank you for helping keep Magical Rhythm Web secure! 🔒
