import { Stack, Fn } from 'aws-cdk-lib';
import * as agentcore from '@aws-cdk/aws-bedrock-agentcore-alpha';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Platform } from 'aws-cdk-lib/aws-ecr-assets';
import { ContainerImageBuild } from 'deploy-time-build';
import { IUserPool, IUserPoolClient } from 'aws-cdk-lib/aws-cognito';
import * as path from 'path';
import { fileURLToPath } from 'url';

// 指定されたCDKスタックに、AgentCoreランタイム関連のリソース一式を作成する関数
export function createAgentCoreRuntime(
  stack: Stack,
  userPool: IUserPool,
  userPoolClient: IUserPoolClient
) {
  // CodeBuildでARM64イメージをビルド（deploy-time-buildを利用）
  const agentImage = new ContainerImageBuild(stack, 'AgentImage', {
    directory: path.dirname(fileURLToPath(import.meta.url)),
    platform: Platform.LINUX_ARM64,
  });

  // スタック名から環境識別子を安定的に抽出（CloudFormation組み込み関数でデプロイ時に解決）
  // ネストされたスタック名: amplify-{appId}-{branchName}-branch-{hash}-{nestedId}-{suffix}
  // TypeScriptの文字列操作だとCDKトークンのリテラル表現に対して動作してしまい、
  // コード変更のたびにトークン番号がずれてリソース名が変わる問題を回避
  const envId = Fn.select(2, Fn.split('-', stack.stackName));

  // AgentCore Browserリソースを作成（エビデンス収集用）
  // ランタイムより先に作成し、ブラウザ名を環境変数で渡す
  const browser = new agentcore.BrowserCustom(stack, 'EvidenceBrowser', {
    browserCustomName: `evidence_browser_${envId}`,
    description: 'Browser for travel expense evidence collection',
    networkConfiguration: agentcore.BrowserNetworkConfiguration.usingPublicNetwork(),
  });

  // AgentCoreランタイムを作成（L2コンストラクト利用）
  const runtime = new agentcore.Runtime(stack, 'UpdateCheckerRuntime', {
    runtimeName: `update_checker_${envId}`,
    agentRuntimeArtifact: agentcore.AgentRuntimeArtifact.fromEcrRepository(
      agentImage.repository,
      agentImage.imageTag
    ),
    environmentVariables: {
      BROWSER_IDENTIFIER: browser.name,
    },
    // AgentCore Identityでインバウンド認証を設定
    authorizerConfiguration: agentcore.RuntimeAuthorizerConfiguration.usingCognito(
      userPool,
      [userPoolClient],
    ),
    networkConfiguration: agentcore.RuntimeNetworkConfiguration.usingPublicNetwork(),
  });

  // Bedrock APIの利用権限を追加
  runtime.addToRolePolicy(
    new iam.PolicyStatement({
      actions: [
        'bedrock:InvokeModel',
        'bedrock:InvokeModelWithResponseStream'
      ],
      resources: [
        'arn:aws:bedrock:*::foundation-model/*',
        'arn:aws:bedrock:*:*:inference-profile/*',
      ],
    })
  );

  // ランタイムのコンテナ実行ロールにブラウザ操作権限を直接付与
  // browser.browserArn（GetAttトークン）がIAMポリシーのリソースとして正しく解決されない
  // 可能性があるため、まずワイルドカードで動作確認し原因を切り分ける
  runtime.addToRolePolicy(
    new iam.PolicyStatement({
      actions: [
        // セッション管理
        'bedrock-agentcore:StartBrowserSession',
        'bedrock-agentcore:StopBrowserSession',
        'bedrock-agentcore:GetBrowserSession',
        // ストリーム接続（Playwright自動化に必須）
        'bedrock-agentcore:UpdateBrowserStream',
        'bedrock-agentcore:ConnectBrowserAutomationStream',
        'bedrock-agentcore:ConnectBrowserLiveViewStream',
        // リスト
        'bedrock-agentcore:ListBrowserSessions',
      ],
      resources: ['*'],
    })
  );

  return { runtime, browser };
}

