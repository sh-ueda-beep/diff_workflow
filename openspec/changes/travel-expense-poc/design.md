## Context

現在のエージェントは `calculator` ツール（四則演算）のみを持つ。PoCとして「出張経費の自動計算」と「エビデンス収集」を追加し、ライブデモで精度を検証できるようにする。

既存のアーキテクチャ:
- バックエンド: `amplify/agent/app.ts` で `@strands-agents/sdk` の `Agent` + `tool()` でツール定義、`BedrockAgentCoreApp` でSSEストリーミング
- フロントエンド: `src/App.tsx` でSSEを受信し、テキストとツール使用状態を表示
- SDK: `bedrock-agentcore/tools/browser` にStrands向けBrowserTools（navigate, click, type, getText, screenshot等）が組み込み済み

## Goals / Non-Goals

**Goals:**
- 「東京から大阪、2名、2泊3日」のような自然言語入力から交通費・宿泊費・日当を自動計算できる
- 計算結果をもとに経路検索サイトにアクセスし、根拠情報を自動取得できる
- ライブデモで動作を見せられる状態にする

**Non-Goals:**
- 本番レベルの経費規定の網羅（PoCなので代表的なルールのみ）
- 経費申請ワークフローとの連携
- スクリーンショット画像の保存・表示（テキストベースのエビデンスで十分）
- フロントエンドの構造化テーブル表示（Markdown表形式でエージェントが出力する）

## Decisions

### 1. 経費計算ツールの設計: AIに計算ロジックを委ねる

**選択**: ツールは経費規定テーブル（日当・宿泊費上限）の参照を提供し、計算自体はエージェント（Claude）が行う。

**代替案**:
- (A) ツール内にルールベースの計算ロジックをハードコード → 柔軟性が低く、規定変更のたびにコード修正が必要
- (B) ツールを経費規定の検索のみにし、計算はAIに任せる → **採用**

**理由**: PoCの目的は「AIの処理精度を検証」すること。AIに計算させることで、ルール解釈の精度をデモできる。ツールは `get_expense_rules` として経費規定データを返すだけにする。

### 2. エビデンス収集: AgentCore BrowserToolsを使用

**選択**: `bedrock-agentcore/tools/browser` のStrands統合（`BrowserTools`）を使い、エージェントが自律的にブラウザ操作する。

**代替案**:
- (A) 経路検索API（NAVITIME, Ekispert等）を直接呼ぶ → 安定だがAPIキー管理が必要、デモのインパクトが薄い
- (B) AgentCore BrowserToolsでブラウザ操作 → **採用**

**理由**: doc/index.mdに「AIブラウザ操作で技術的に実現可能」と記載。ブラウザ操作のデモは技術的インパクトが大きく、PoC向き。SDKが既にStrands向けツール群（navigate, type, click, getText）を提供しており、`browser.tools` をAgentに渡すだけで統合可能。

### 3. エージェント構成: 単一エージェント + 複数ツール

**選択**: 1つのAgentに `get_expense_rules`, `calculator`, BrowserTools を全て持たせる。

**代替案**:
- (A) マルチエージェント（経費計算Agent + エビデンス収集Agent） → 複雑、PoCには過剰
- (B) 単一エージェント + 全ツール → **採用**

**理由**: PoCとしてシンプルさを優先。Claudeは複数ツールを適切に使い分ける能力がある。

### 4. CDKインフラ: Browser機能の有効化

AgentCore BrowserToolsを使用するには、CDKスタックでBrowserリソースを作成し、ランタイムにアクセス権限を付与する必要がある。`@aws-cdk/aws-bedrock-agentcore-alpha` のBrowser L2コンストラクトを `amplify/agent/resource.ts` に追加する。

### 5. SSEイベントでのツール使用通知

現在の `app.ts` はテキストイベントのみをストリーミングしている。ツール使用開始・完了を通知するために、`agent.stream()` のイベントから `toolUse` / `toolResult` イベントも `yield` する。フロントエンドの既存のツール追跡UIがそのまま活用できる。

## Risks / Trade-offs

- **BrowserTools の安定性**: ブラウザ操作は外部サイトのUI変更に弱い → デモ前にターゲットサイトの動作確認を行う。テキスト取得（getText）がメインなのでスクリーンショットよりは安定。
- **AgentCore Browser の利用制限**: Browser機能がap-northeast-1で利用可能か要確認 → 利用不可の場合は経路検索APIにフォールバック。
- **経費規定の正確性**: PoCの規定テーブルはモックデータ → デモ時に「規定はカスタマイズ可能」と説明する。
- **コールドスタート**: BrowserToolsのセッション開始に時間がかかる可能性 → デモ前にウォームアップリクエストを送る。
