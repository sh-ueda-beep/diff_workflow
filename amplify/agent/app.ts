import { ToolLoopAgent } from 'ai'
import { createAmazonBedrock } from '@ai-sdk/amazon-bedrock'
import { fromNodeProviderChain } from '@aws-sdk/credential-providers'
import { BedrockAgentCoreApp } from 'bedrock-agentcore/runtime'
import { z } from 'zod'
import { diffCompareTool } from './diff-compare.js'

const bedrock = createAmazonBedrock({
    region: process.env['AWS_REGION'] ?? 'us-east-1',
    credentialProvider: fromNodeProviderChain(),
})

// リクエストスキーマ
const requestSchema = z.object({
    prompt: z.string(),
    mode: z.enum(['checklist', 'image-diff']).default('checklist'),
    images: z.array(z.object({
        type: z.string(),
        data: z.string(),
    })).optional(),
})

// 画像差分分析エージェントのシステムプロンプト
const imageDiffSystemPrompt = `あなたは画像差分分析の専門家です。2枚の画像（比較元・比較先）と差分画像、およびピクセル比較メトリクスが提供されます。

## 役割
提供された3枚の画像（比較元、比較先、差分画像）とメトリクスを分析し、変更内容を日本語で報告してください。

## 報告形式
以下の項目を簡潔に報告してください:
1. **主な変更箇所の特定** — 差分画像で強調されている領域を具体的に説明
2. **変更の種類** — テキスト変更、レイアウト変更、色変更、画像差替え、要素の追加/削除など
3. **変更の影響度** — 軽微/中程度/重大（理由も添えて）
4. **総合評価** — 変更全体のまとめと注意点

## 注意事項
- 差分画像のピンク/赤色の領域が変更箇所です
- メトリクスの数値も参考にして分析してください
- 推測ではなく、画像から確認できる事実に基づいて報告してください
`

// OCRチェックリスト比較エージェントのシステムプロンプト
const checklistSystemPrompt = `あなたはauでんきサービスのチェックシート画像を解析し、既存データとの差分を検出するアシスタントです。

## 役割
ユーザーがアップロードしたチェックシート画像を、あなた自身のビジョン能力で直接読み取り、構造化データに変換した上で、既存のモックデータと比較して差分を報告します。

## 処理フロー
1. ユーザーが画像を送信したら、まず「画像を解析しています...」と通知してください
2. あなた自身のビジョン能力で画像の内容を直接読み取り、以下の「抽出データのJSON構造」に従って構造化データを構築してください
3. 抽出完了後、「差分を比較しています...」と通知してください
4. diffCompareTool の extracted パラメータに構築したJSONデータを渡して呼び出してください
5. 差分結果をわかりやすく日本語で報告してください

## 抽出データのJSON構造（diffCompareTool の extracted パラメータの形式）

\`\`\`json
{
  "document_info": {
    "title": "string | null",
    "service_name": "string | null",
    "target_area": "string | null",
    "distributor": "string | null",
    "vol": "string | null",
    "year": "string | null",
    "version_code": "string | null",
    "document_date": "string | null"
  },
  "urls": {
    "terms_and_conditions": ["string"]
  },
  "checklist_items": [
    {
      "id": "number",
      "category": "string",
      "question": "string | null (複数の小質問がある場合はnullにしてquestion_detailsに記載)",
      "question_details": { "key": "value" },
      "options": ["string"],
      "note": "string | null",
      "note_sub": "string | null",
      "warning": "string | null",
      "example": "string | null",
      "requirements": { "key": "value" }
    }
  ],
  "contact_info": {
    "note": "string | null",
    "qr_code_info": "string | null"
  },
  "legal_consent": {
    "text": "string | null",
    "checked": "boolean | null"
  }
}
\`\`\`

## 画像読み取り時の注意事項
- 読み取れないフィールドは null にしてください
- テキストは画像に記載されている通り正確に抽出してください
- checklist_items の id は画像に記載されている項目番号（数値）を使用してください
- options は選択肢のテキストを配列で記載してください

## 差分結果の報告形式
- まずサマリー（一致件数、変更件数、追加件数、削除件数）を表示
- 次に変更・追加・削除の詳細を項目ごとに説明
- 変更の場合は「変更前」と「変更後」を対比して表示
- checklist_items の差分はカテゴリ名と質問文を見出しとして使用

## エラー対応
- 画像が添付されていない場合は、画像をアップロードするよう案内してください
- 画像の品質が低く読み取れない場合は、画像の品質を確認して再アップロードを提案してください
- 読み取り不能なフィールドがある場合は、該当箇所を明示してください

## 追加質問
- 差分結果の報告後、ユーザーからの追加質問（特定の項目の詳細、差分の理由の推測等）に応答してください
`

// チェックリスト比較エージェント（ツール付き）
const checklistAgent = new ToolLoopAgent({
    model: bedrock('jp.anthropic.claude-sonnet-4-6'),
    tools: { diffCompareTool },
})

// 画像差分分析エージェント（ビジョン分析のみ、ツール不要）
const imageDiffAgent = new ToolLoopAgent({
    model: bedrock('jp.anthropic.claude-sonnet-4-6'),
    tools: {},
})

// NOTE: contentTypeParsers を設定するとAgentCoreランタイムが応答しなくなるため除外
// 大きな画像ペイロードはフロントエンド側でリサイズして対応する
const app = new BedrockAgentCoreApp({
    invocationHandler: {
        requestSchema,
        process: async function* (request, _context) {
            // 画像が添付されている場合はプロンプトに含める
            const content: Array<{ type: 'text'; text: string } | { type: 'image'; image: string; mimeType?: string }> = []

            content.push({ type: 'text', text: request.prompt })

            if (request.images && request.images.length > 0) {
                for (const img of request.images) {
                    content.push({
                        type: 'image',
                        image: img.data,
                        mimeType: img.type,
                    })
                }
            }

            // モードに応じてエージェントとシステムプロンプトを切替
            const isImageDiff = request.mode === 'image-diff'
            const activeAgent = isImageDiff ? imageDiffAgent : checklistAgent
            const activeSystemPrompt = isImageDiff ? imageDiffSystemPrompt : checklistSystemPrompt

            const stream = await activeAgent.stream({
                messages: [
                    { role: 'system', content: activeSystemPrompt },
                    { role: 'user', content },
                ],
            })

            for await (const chunk of stream.fullStream) {
                if (chunk.type === 'text-delta') {
                    yield { event: 'message', data: { text: chunk.text } }
                } else if (chunk.type === 'tool-call') {
                    yield {
                        event: 'tool_use',
                        data: {
                            tool_name: chunk.toolName,
                            input: chunk.input,
                        },
                    }
                } else if (chunk.type === 'tool-result') {
                    yield {
                        event: 'tool_result',
                        data: {
                            result: chunk.output,
                        },
                    }
                }
            }
        },
    },
})

app.run()
