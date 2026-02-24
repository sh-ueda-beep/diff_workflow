# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## プロジェクト概要

AWS Amplify Gen2 + Bedrock AgentCore を使ったフルスタック・フルサーバーレスのAIエージェントWebアプリ。Cognito認証付きのReactチャットフロントエンドから、コンテナ化されたエージェントランタイムにSSEストリーミングで通信し、出張経費の計算・エビデンス収集を行う。

## コマンド

```bash
npm run dev          # Viteフロントエンド開発サーバー
npm run dev:agent    # tsxでエージェントコードをウォッチ実行
npm run build        # TypeScriptチェック + Viteビルド
npx ampx sandbox     # ローカル開発用の占有インフラを一時デプロイ
```

デプロイはAmplify Gen2経由で自動化されている（`npx ampx pipeline-deploy`）。ブランチをpushすれば自動デプロイされる。

## アーキテクチャ

### バックエンド（amplify/）

- **`backend.ts`** — エントリポイント。`defineBackend`でauth定義後、`backend.createStack('AgentCoreStack')`で独立CDKスタックを作成。ランタイムARNを`backend.addOutput`でフロントエンドに公開。
- **`auth/resource.ts`** — Cognitoユーザープール設定（メールログイン）。
- **`agent/resource.ts`** — CDKリソース定義。CodeBuildでARM64 Dockerイメージをビルド（`deploy-time-build`利用）、Cognito認証、Bedrock権限付与。環境IDは`Fn.split`/`Fn.select`でスタック名から抽出（CDKトークン問題の回避）。
- **`agent/app.ts`** — 出張経費エージェント本体。`@strands-agents/sdk`でツール（calculator, get_expense_rules, BrowserTools）を定義し、`bedrock-agentcore/runtime`のBedrockAgentCoreAppでSSEストリーミング。

重要パターン：Amplify Gen2標準リソース（auth）とカスタムCDKスタック（AgentCore）が`backend.createStack()`で共存している。

### フロントエンド（src/）

- **`main.tsx`** — Amplify初期化 + `<Authenticator>`ラッパー（日本語ロケール）。
- **`App.tsx`** — チャットUI。CognitoアクセストークンでAgentCore Runtime APIを`fetch()`直接呼び出し、SSEイベント（message/tool_use/tool_result）をパース。ツール使用状態（実行中/完了）をインラインで追跡表示。

フロントエンドは`amplify_outputs.json`からランタイムARNと認証設定を読み取る。`amplify_outputs.json`が存在しない場合、vite.config.tsが`amplify_outputs.stub.json`にフォールバック。

## 主要な依存関係

- `@aws-cdk/aws-bedrock-agentcore-alpha` — AgentCoreのL2 CDKコンストラクト（alpha版）
- `@strands-agents/sdk` — エージェントフレームワーク（ツール定義・モデル・ストリーミング）
- `bedrock-agentcore` — AgentCoreランタイムSDK（SSEストリーミング、BrowserTools）
- `deploy-time-build` — CDKデプロイ時にCodeBuildでDockerイメージをビルド
- `aws-cdk-lib@2.233.0` — CDKバージョン（agentcore-alphaと合わせる必要あり）
- `@aws-sdk/client-cloudformation` — `3.936.0`にルートpackage.jsonのoverridesで固定

## 規約

- コード内コメントは日本語で記述
- ルートとamplify/の両方で`"type": "module"`（ESM）
- amplifyのtsconfig: `target: es2022`, `module: es2022`。フロントエンドのtsconfig: `target: ES2020`
- エージェントツールの入力バリデーションにはZodスキーマを使用
- SSEストリーミングのイベント種別: `message`（テキスト）, `tool_use`（ツール開始）, `tool_result`（ツール完了）
