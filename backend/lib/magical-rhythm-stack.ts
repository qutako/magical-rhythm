import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import { Construct } from 'constructs';

export class MagicalRhythmStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // Bedrock model ARN - Amazon Nova 2 Lite
    const bedrockModelArn = `arn:aws:bedrock:${this.region}::foundation-model/amazon.nova-lite-v1:0`;

    // Dead Letter Queue for failed Lambda invocations
    const deadLetterQueue = new sqs.Queue(this, 'LambdaDeadLetterQueue', {
      queueName: 'magical-rhythm-lambda-dlq',
      retentionPeriod: cdk.Duration.days(14), // Keep failed messages for 14 days
      visibilityTimeout: cdk.Duration.minutes(5),
    });

    // Error handling queue for processing failed requests
    const errorQueue = new sqs.Queue(this, 'ErrorProcessingQueue', {
      queueName: 'magical-rhythm-error-processing',
      retentionPeriod: cdk.Duration.days(7),
      visibilityTimeout: cdk.Duration.minutes(2),
      deadLetterQueue: {
        queue: deadLetterQueue,
        maxReceiveCount: 3, // After 3 failed processing attempts, send to DLQ
      },
    });

    // IAM role for Lambda functions to access Bedrock and SQS
    const lambdaExecutionRole = new iam.Role(this, 'LambdaExecutionRole', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSLambdaBasicExecutionRole'),
      ],
      inlinePolicies: {
        BedrockAccess: new iam.PolicyDocument({
          statements: [
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: ['bedrock:InvokeModel'],
              resources: [bedrockModelArn],
            }),
          ],
        }),
        SQSAccess: new iam.PolicyDocument({
          statements: [
            new iam.PolicyStatement({
              effect: iam.Effect.ALLOW,
              actions: [
                'sqs:SendMessage',
                'sqs:GetQueueAttributes',
                'sqs:GetQueueUrl',
              ],
              resources: [errorQueue.queueArn, deadLetterQueue.queueArn],
            }),
          ],
        }),
      },
    });

    // Player Agent Lambda Function with performance optimizations and error handling
    const playerAgentFunction = new lambda.Function(this, 'PlayerAgentFunction', {
      runtime: lambda.Runtime.NODEJS_24_X,
      handler: 'index.handler',
      code: lambda.Code.fromAsset('dist/functions/player-agent'),
      timeout: cdk.Duration.seconds(3),
      memorySize: 512,
      role: lambdaExecutionRole,
      environment: {
        BEDROCK_REGION: this.region,
        BEDROCK_MODEL_ID: 'amazon.nova-lite-v1:0',
        ERROR_QUEUE_URL: errorQueue.queueUrl,
        DLQ_URL: deadLetterQueue.queueUrl,
        // Enable latency optimization
        AWS_NODEJS_CONNECTION_REUSE_ENABLED: '1',
        // Security: Configure allowed origins (set via CDK context or environment)
        ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS || 'http://localhost:3000',
        PRODUCTION_ORIGIN: process.env.PRODUCTION_ORIGIN || '',
        NODE_ENV: process.env.NODE_ENV || 'production',
      },
      // Configure reserved concurrency for consistent performance
      reservedConcurrentExecutions: 10,
      // Configure dead letter queue for failed invocations
      deadLetterQueue: deadLetterQueue,
      // Enable retry configuration
      retryAttempts: 2,
    });

    // Add provisioned concurrency for warm starts (optional, can be enabled for production)
    const playerAgentAlias = new lambda.Alias(this, 'PlayerAgentAlias', {
      aliasName: 'live',
      version: playerAgentFunction.currentVersion,
    });

    // Provisioned concurrency (uncomment for production)
    // new lambda.ProvisionedConcurrencyConfig(this, 'PlayerAgentProvisionedConcurrency', {
    //   function: playerAgentFunction,
    //   alias: playerAgentAlias,
    //   provisionedConcurrentExecutions: 2,
    // });

    // Judge Agent Lambda Function with error handling
    const judgeAgentFunction = new lambda.Function(this, 'JudgeAgentFunction', {
      runtime: lambda.Runtime.NODEJS_24_X,
      handler: 'index.handler',
      code: lambda.Code.fromAsset('dist/functions/judge-agent'),
      timeout: cdk.Duration.seconds(3),
      memorySize: 512,
      role: lambdaExecutionRole,
      environment: {
        BEDROCK_REGION: this.region,
        BEDROCK_MODEL_ID: 'amazon.nova-lite-v1:0',
        ERROR_QUEUE_URL: errorQueue.queueUrl,
        DLQ_URL: deadLetterQueue.queueUrl,
        // Security: Configure allowed origins (set via CDK context or environment)
        ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS || 'http://localhost:3000',
        PRODUCTION_ORIGIN: process.env.PRODUCTION_ORIGIN || '',
        NODE_ENV: process.env.NODE_ENV || 'production',
      },
      // Configure dead letter queue for failed invocations
      deadLetterQueue: deadLetterQueue,
      // Enable retry configuration
      retryAttempts: 2,
    });

    // CloudWatch Alarms for monitoring
    const playerAgentErrorAlarm = new cloudwatch.Alarm(this, 'PlayerAgentErrorAlarm', {
      metric: playerAgentFunction.metricErrors({
        period: cdk.Duration.minutes(5),
      }),
      threshold: 5, // Alert if more than 5 errors in 5 minutes
      evaluationPeriods: 1,
      alarmDescription: 'Player Agent Lambda function error rate is too high',
    });

    const judgeAgentErrorAlarm = new cloudwatch.Alarm(this, 'JudgeAgentErrorAlarm', {
      metric: judgeAgentFunction.metricErrors({
        period: cdk.Duration.minutes(5),
      }),
      threshold: 5, // Alert if more than 5 errors in 5 minutes
      evaluationPeriods: 1,
      alarmDescription: 'Judge Agent Lambda function error rate is too high',
    });

    const playerAgentLatencyAlarm = new cloudwatch.Alarm(this, 'PlayerAgentLatencyAlarm', {
      metric: playerAgentFunction.metricDuration({
        period: cdk.Duration.minutes(5),
      }),
      threshold: 2000, // Alert if average duration > 2 seconds
      evaluationPeriods: 2,
      alarmDescription: 'Player Agent Lambda function latency is too high',
    });

    const judgeAgentLatencyAlarm = new cloudwatch.Alarm(this, 'JudgeAgentLatencyAlarm', {
      metric: judgeAgentFunction.metricDuration({
        period: cdk.Duration.minutes(5),
      }),
      threshold: 1500, // Alert if average duration > 1.5 seconds
      evaluationPeriods: 2,
      alarmDescription: 'Judge Agent Lambda function latency is too high',
    });
    // API Gateway REST API with enhanced security
    const api = new apigateway.RestApi(this, 'MagicalRhythmApi', {
      restApiName: 'Magical Rhythm API',
      description: 'API for Magical Rhythm Web game backend services',
      defaultCorsPreflightOptions: {
        // In production, replace with your actual domain
        allowOrigins: process.env.ALLOWED_ORIGINS 
          ? process.env.ALLOWED_ORIGINS.split(',')
          : ['http://localhost:3000'],
        allowMethods: ['POST', 'OPTIONS'],
        allowHeaders: [
          'Content-Type', 
          'Authorization', 
          'X-Requested-With',
          'X-Request-Id'
        ],
        maxAge: cdk.Duration.minutes(10),
        allowCredentials: false, // Set to true if using cookies/auth
      },
      // Enable throttling for rate limiting
      deployOptions: {
        throttlingRateLimit: 100, // 100 requests per second
        throttlingBurstLimit: 200, // 200 concurrent requests
        loggingLevel: apigateway.MethodLoggingLevel.ERROR,
        dataTraceEnabled: false, // Disable data tracing for security
        metricsEnabled: true,
      },
    });

    // Request models for validation
    const playerAgentRequestModel = api.addModel('PlayerAgentRequestModel', {
      contentType: 'application/json',
      modelName: 'PlayerAgentRequest',
      schema: {
        type: apigateway.JsonSchemaType.OBJECT,
        required: ['previousWord', 'persona'],
        properties: {
          previousWord: {
            type: apigateway.JsonSchemaType.STRING,
            minLength: 1,
            maxLength: 100,
          },
          persona: {
            type: apigateway.JsonSchemaType.STRING,
            enum: ['studious', 'gal', 'oldman'],
          },
          gameContext: {
            type: apigateway.JsonSchemaType.ARRAY,
            items: {
              type: apigateway.JsonSchemaType.STRING,
            },
            maxItems: 10,
          },
        },
      },
    });

    const judgeRequestModel = api.addModel('JudgeRequestModel', {
      contentType: 'application/json',
      modelName: 'JudgeRequest',
      schema: {
        type: apigateway.JsonSchemaType.OBJECT,
        required: ['previousWord', 'currentWord'],
        properties: {
          previousWord: {
            type: apigateway.JsonSchemaType.STRING,
            minLength: 1,
            maxLength: 100,
          },
          currentWord: {
            type: apigateway.JsonSchemaType.STRING,
            minLength: 1,
            maxLength: 100,
          },
          context: {
            type: apigateway.JsonSchemaType.ARRAY,
            items: {
              type: apigateway.JsonSchemaType.STRING,
            },
            maxItems: 10,
          },
        },
      },
    });

    // Request validator
    const requestValidator = new apigateway.RequestValidator(this, 'RequestValidator', {
      restApi: api,
      validateRequestBody: true,
      validateRequestParameters: true,
    });

    // Player Agent endpoint with throttling
    const playerAgentResource = api.root.addResource('player-agent');
    playerAgentResource.addMethod('POST', new apigateway.LambdaIntegration(playerAgentFunction, {
      // Configure integration timeout
      timeout: cdk.Duration.seconds(29), // API Gateway max timeout
      // Enable proxy integration for better error handling
      proxy: true,
    }), {
      requestValidator,
      requestModels: {
        'application/json': playerAgentRequestModel,
      },
      // Add throttling settings
      throttle: {
        rateLimit: 100, // 100 requests per second
        burstLimit: 200, // 200 concurrent requests
      },
    });

    // Judge Agent endpoint with throttling
    const judgeAgentResource = api.root.addResource('judge-agent');
    judgeAgentResource.addMethod('POST', new apigateway.LambdaIntegration(judgeAgentFunction, {
      // Configure integration timeout
      timeout: cdk.Duration.seconds(29), // API Gateway max timeout
      // Enable proxy integration for better error handling
      proxy: true,
    }), {
      requestValidator,
      requestModels: {
        'application/json': judgeRequestModel,
      },
      // Add throttling settings
      throttle: {
        rateLimit: 100, // 100 requests per second
        burstLimit: 200, // 200 concurrent requests
      },
    });

    // Outputs
    new cdk.CfnOutput(this, 'ApiUrl', {
      value: api.url,
      description: 'API Gateway endpoint URL for Magical Rhythm backend',
      exportName: 'MagicalRhythmApiUrl',
    });

    new cdk.CfnOutput(this, 'PlayerAgentFunctionName', {
      value: playerAgentFunction.functionName,
      description: 'Player Agent Lambda function name',
    });

    new cdk.CfnOutput(this, 'JudgeAgentFunctionName', {
      value: judgeAgentFunction.functionName,
      description: 'Judge Agent Lambda function name',
    });

    new cdk.CfnOutput(this, 'DeadLetterQueueUrl', {
      value: deadLetterQueue.queueUrl,
      description: 'Dead Letter Queue URL for failed Lambda invocations',
    });

    new cdk.CfnOutput(this, 'ErrorQueueUrl', {
      value: errorQueue.queueUrl,
      description: 'Error Processing Queue URL',
    });
  }
}