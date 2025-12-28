#!/usr/bin/env node
import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import { MagicalRhythmStack } from '../lib/magical-rhythm-stack';

const app = new cdk.App();

new MagicalRhythmStack(app, 'MagicalRhythmStack', {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION,
  },
});