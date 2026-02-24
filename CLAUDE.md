# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## プロジェクト概要

AWS Amplify Gen2 + Bedrock AgentCore を使ったフルサーバーレスの差分検出Webアプリ。Cognito認証付きのReactフロントエンドから、画像ピクセル比較（Docker Lambda）とOCRチェックリスト比較（AgentCore SSE）の2つのワークフローを提供する。

## コマンド

```bash
npm run dev          # Viteフロントエンド開発サーバー（http://localhost:5173）
npm run dev:agent    # tsxでエージェントコードをウォッチ実行（amplify/agent/app.ts）
npm run build        # TypeScriptチェック + Viteビルド（amplify_outputs.json未生成時はstubを自動コピー）
npx ampx sandbox     # ローカル開発用の占有インフラを一時デプロイ（初回5〜10分）
```

デプロイはAmplify Gen2経由で自動化（`amplify.yml`参照）。ブランチをpushすれば自動デプロイされる。

## アーキテクチャ

3つの独立したCDKスタックがAmplify Gen2上で共存する構成:

```
フロントエンド (React + Vite)
  ├─ [画像比較] → ImageCompareStack: API Gateway V2 (JWT) → Docker Lambda (sharp + Bedrock)
  └─ [OCR比較] → AgentCoreStack: AgentCore Runtime (Cognito) → コンテナ (ToolLoopAgent SSE)
                                                                  └─ diffCompareTool
認証 → Amplify標準スタック: Cognito User Pool (メールログイン)
```

### バックエンド（amplify/）

**`backend.ts`** がエントリポイント。`defineBackend({ auth })`でAmplify標準認証を定義後、`backend.createStack()`で`AgentCoreStack`と`ImageCompareStack`を追加。`backend.addOutput({ custom: { agentRuntimeArn, imageCompareApiUrl } })`でフロントエンドに公開。

#### AgentCore（OCRチェックリスト比較）— `amplify/agent/`
- **`resource.ts`** — `deploy-time-build`の`ContainerImageBuild`でARM64 Dockerイメージをビルド。`agentcore.Runtime`でCognito認証 + Bedrock権限付与。環境IDは`Fn.select(2, Fn.split('-', stack.stackName))`で安定抽出（CDKトークン問題の回避）。
- **`app.ts`** — `ai` SDKの`ToolLoopAgent` + `BedrockAgentCoreApp`でSSEストリーミング。Claude Haiku 4.5（`jp.` 日本クロスリージョン推論）のビジョン機能でOCR、`diffCompareTool`でモックデータと比較。
- **`diff-compare.ts`** — `ai` SDKの`tool()`でフィールド単位差分比較。`mock-checklist.ts`のauでんきデータを基準に比較。
- 独自の`package.json`と`Dockerfile`を持つ（コンテナ内で`npm install` → `npx tsx app.ts`）。

#### 画像比較Lambda — `amplify/image-compare-lambda/`
- **`resource.ts`** — `DockerImageFunction`（ARM64, 1024MB, 5分タイムアウト）+ `HttpApi`（API Gateway V2）+ `HttpJwtAuthorizer`（Cognito JWT）。
- **`handler.ts`** — JSON入力（`{ image1Base64, image2Base64 }`）を受け取り、`compareImages()`でピクセル比較後、差分があればBedrock Claude Sonnetで3画像（元・先・差分）を分析。
- **`image-compare.ts`** — sharp（リサイズ・RGBA変換）+ pixelmatch（ピクセル比較）+ pngjs（差分画像生成）。
- 独自の`package.json`と`Dockerfile`を持つ（Lambda ARM64イメージ + libvips-devel）。

### フロントエンド（src/）

- **`main.tsx`** — `Amplify.configure(outputs)` + `<Authenticator>`ラッパー（日本語ロケール）。
- **`App.tsx`** — タブ切替UI（画像比較 / チェックシート比較）。画像比較はLambda APIにBase64 JSON送信、OCR比較はAgentCore Runtime APIにSSE接続。両方ともCognitoアクセストークンを`fetchAuthSession()`で取得して`Authorization: Bearer`で送信。
- **`components/ui/`** — shadcn/uiベースのコンポーネント（CVA + Radix UI）。
- **`components/ai-elements/`** — 業務固有の差分表示コンポーネント。

フロントエンドは`amplify_outputs.json`から`custom.imageCompareApiUrl`と`custom.agentRuntimeArn`を読み取る。ファイル未生成時はvite.config.tsが`amplify_outputs.stub.json`にフォールバック。

## 主要な依存関係とバージョン制約

- `aws-cdk-lib@2.233.0` と `@aws-cdk/aws-bedrock-agentcore-alpha@2.233.0-alpha.0` — バージョンを合わせる必要あり
- `@aws-sdk/client-cloudformation` — `3.936.0`にルートpackage.jsonのoverridesで固定
- `ai@^6` + `@ai-sdk/amazon-bedrock@^4` — エージェント（`ToolLoopAgent`）とLambda（`generateText`）の両方で使用
- `sharp` / `pixelmatch` / `pngjs` — Lambda内のみ（`amplify/image-compare-lambda/package.json`で管理）
- `bedrock-agentcore` — AgentCoreランタイムSDK。ルートとエージェント両方の`package.json`に記載

## 規約

- コード内コメントは日本語で記述
- ルート、`amplify/`、各Lambda/エージェントディレクトリすべてで`"type": "module"`（ESM）
- amplifyのtsconfig: `target: es2022`, `module: es2022`。フロントエンドのtsconfig: `target: ES2020`
- パスエイリアス: `@/*` → `./src/*`（tsconfig.json + vite.config.ts の両方で設定）
- エージェントツールの入力バリデーションにはZodスキーマを使用
- SSEストリーミングのイベント種別: `message`（テキスト）, `tool_use`（ツール開始）, `tool_result`（ツール完了）
- Lambda/エージェントの各ディレクトリは独自のpackage.jsonとDockerfileを持ち、コンテナ内で独立してnpm installされる
