#!/usr/bin/env node
import { App } from 'aws-cdk-lib';
import { contextLookup, loadConfig } from '../lib/config.ts';
import { buildStacks } from '../lib/stacks.ts';

const app = new App();
buildStacks(app, loadConfig(contextLookup((k) => app.node.tryGetContext(k))));
app.synth();
