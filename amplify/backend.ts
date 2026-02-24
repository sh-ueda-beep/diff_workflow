import { defineBackend } from '@aws-amplify/backend';
import { Tags } from 'aws-cdk-lib';
import { auth } from './auth/resource';
import { createAgentCoreRuntime } from './agent/resource';
import { createImageCompareLambda } from './image-compare-lambda/resource';

// Amplify標準バックエンドのうち、認証機能を利用
const backend = defineBackend({
  auth,
});

// SCP準拠のためスタック全体にタグを付与
Tags.of(backend.stack).add('Project', 'diff-workflow');
Tags.of(backend.stack).add('Environment', 'production');
Tags.of(backend.stack).add('ManagedBy', 'amplify');

// AgentCore（Amplify標準外）用のCDKスタックを作成
const agentCoreStack = backend.createStack('AgentCoreStack');
Tags.of(agentCoreStack).add('Project', 'diff-workflow');
Tags.of(agentCoreStack).add('Environment', 'production');
Tags.of(agentCoreStack).add('ManagedBy', 'amplify');

// AgentCoreランタイムのリソースを作成（OCRチェックリスト比較エージェント）
const { runtime } = createAgentCoreRuntime(
  agentCoreStack,
  backend.auth.resources.userPool,
  backend.auth.resources.userPoolClient
);

// 画像比較Lambda + API Gatewayリソースを作成
const imageCompareStack = backend.createStack('ImageCompareStack');
Tags.of(imageCompareStack).add('Project', 'diff-workflow');
Tags.of(imageCompareStack).add('Environment', 'production');
Tags.of(imageCompareStack).add('ManagedBy', 'amplify');

const { httpApi } = createImageCompareLambda(
  imageCompareStack,
  backend.auth.resources.userPool,
  backend.auth.resources.userPoolClient
);

// 出力に追加
backend.addOutput({
  custom: {
    agentRuntimeArn: runtime.agentRuntimeArn,
    imageCompareApiUrl: httpApi.apiEndpoint,
  },
});
