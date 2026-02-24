## 1. 経費計算ツールの実装

- [ ] 1.1 `amplify/agent/app.ts` に経費規定のモックデータを定義する（国内: 日当2,500円、宿泊費上限10,000円、新幹線・飛行機の利用条件 / 海外: 同様の構造）
- [ ] 1.2 `get_expense_rules` ツールを実装する（Zodスキーマで `category: "domestic" | "overseas"` をバリデーション、該当する規定データをJSONで返却）
- [ ] 1.3 Agentのtools配列に `get_expense_rules` を追加する
- [ ] 1.4 Agentのシステムプロンプトに経費計算エージェントとしての役割と、Markdown表形式での出力指示を追加する

## 2. SSEツール使用通知の実装

- [ ] 2.1 `app.ts` のストリーミングハンドラで `toolUse` イベント（ツール名を含む）を `yield` する
- [ ] 2.2 `app.ts` のストリーミングハンドラで `toolResult` イベントを `yield` する
- [ ] 2.3 フロントエンド `src/App.tsx` のSSEパーサーが `tool_use` / `tool_result` イベントを正しく処理することを確認する

## 3. BrowserTools統合（エビデンス収集）

- [ ] 3.1 `amplify/agent/resource.ts` にAgentCore Browserリソース（L2コンストラクト）を追加し、ランタイムロールにブラウザ操作権限を付与する
- [ ] 3.2 `amplify/agent/app.ts` で `BrowserTools` をインスタンス化し、Agentのtools配列に `browser.tools` を展開して追加する
- [ ] 3.3 invocationハンドラにブラウザセッションのライフサイクル管理を追加する（リクエスト開始時にstartSession、完了時にstopSession）
- [ ] 3.4 Agentのシステムプロンプトにエビデンス収集の手順（経路検索サイトへのアクセス方法、getText でテキスト取得）を追加する

## 4. デプロイと動作確認

- [ ] 4.1 `amplify/agent/Dockerfile` にBrowserTools関連の依存（playwright等）が含まれることを確認し、必要に応じて更新する
- [ ] 4.2 ローカルでTypeScriptビルドが通ることを確認する（`npm run build`）
- [ ] 4.3 デプロイして経費計算の動作確認を行う（「東京から大阪、2名、2泊3日」で内訳が出力されるか）
- [ ] 4.4 エビデンス収集の動作確認を行う（経路検索サイトにアクセスして結果が返るか）
- [ ] 4.5 Browser機能がap-northeast-1で利用不可の場合、フォールバック対応を検討する
