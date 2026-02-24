// 必要なパッケージをインポート
import { useState, useRef, useEffect, type FormEvent } from 'react';
import { fetchAuthSession } from 'aws-amplify/auth';
import ReactMarkdown from 'react-markdown';
import './App.css';
import outputs from '../amplify_outputs.json';

// Amplify outputs から設定を取得
const AGENT_ARN = outputs.custom?.agentRuntimeArn;

// クイック例文
const EXAMPLES = [
  '東京から大阪、2名、2泊3日の出張経費を計算して',
  '名古屋から福岡、1名、1泊2日の経費は？',
  '東京から仙台の出張経費を計算して、エビデンスも取得して',
];

// ツール名の日本語マッピング
const TOOL_LABELS: Record<string, string> = {
  get_expense_rules: '経費規定を取得',
  calculator: '計算を実行',
  navigate: 'Webページにアクセス',
  click: 'ボタンをクリック',
  type: 'テキストを入力',
  getText: 'テキストを取得',
  getHtml: 'HTMLを取得',
  screenshot: 'スクリーンショットを取得',
};

// チャットメッセージの型定義
interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  isToolUsing?: boolean;
  toolCompleted?: boolean;
  toolName?: string;
  toolInput?: unknown;
  toolResult?: string;
}

// メインのアプリケーションコンポーネント
function App() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // メッセージ追加時に自動スクロール
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // メッセージ送信処理
  const sendMessage = async (text: string) => {
    if (!text.trim() || loading) return;

    // ユーザーメッセージを作成
    const userMessage: Message = { id: crypto.randomUUID(), role: 'user', content: text.trim() };

    // メッセージ配列に追加（ユーザー発言 + 空のAI応答）
    setMessages(prev => [...prev, userMessage, { id: crypto.randomUUID(), role: 'assistant', content: '' }]);
    setInput('');
    setLoading(true);

    // Cognito認証トークンを取得
    const session = await fetchAuthSession();
    const accessToken = session.tokens?.accessToken?.toString();

    // AgentCore Runtime APIを呼び出し
    const url = `https://bedrock-agentcore.ap-northeast-1.amazonaws.com/runtimes/${encodeURIComponent(AGENT_ARN)}/invocations?qualifier=DEFAULT`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'Accept': 'text/event-stream',
        'x-amzn-bedrock-agentcore-runtime-session-id': crypto.randomUUID(),
      },
      body: JSON.stringify({ prompt: userMessage.content }),
    });

    // SSEストリーミングを処理
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let isInToolUse = false;
    let toolIdx = -1;

    // ストリームを読み続ける
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      // 受信データを行ごとに処理
      let sseEventName = '';
      for (const line of decoder.decode(value, { stream: true }).split('\n')) {
        // SSEイベント名を取得
        if (line.startsWith('event: ')) {
          sseEventName = line.slice(7).trim();
          continue;
        }
        if (!line.startsWith('data: ')) continue;
        const data = line.slice(6);
        if (data === '[DONE]') continue;
        const parsed = JSON.parse(data);

        // ツール使用開始イベント
        if (sseEventName === 'tool_use') {
          isInToolUse = true;
          const savedBuffer = buffer;
          const toolName = parsed.tool_name || parsed.name || 'tool';
          const toolInput = parsed.input;
          setMessages(prev => {
            const msgs = [...prev];
            if (savedBuffer) {
              msgs[msgs.length - 1] = { ...msgs[msgs.length - 1], content: savedBuffer };
              toolIdx = msgs.length;
              msgs.push({ id: crypto.randomUUID(), role: 'assistant', content: '', isToolUsing: true, toolName, toolInput });
            } else {
              toolIdx = msgs.length - 1;
              msgs[msgs.length - 1] = { ...msgs[msgs.length - 1], isToolUsing: true, toolName, toolInput };
            }
            return msgs;
          });
          buffer = '';
          sseEventName = '';
          continue;
        }

        // ツール完了イベント
        if (sseEventName === 'tool_result') {
          const savedIdx = toolIdx;
          const toolResult = parsed.result;
          setMessages(prev => {
            const msgs = [...prev];
            if (savedIdx >= 0 && savedIdx < msgs.length) {
              msgs[savedIdx] = { ...msgs[savedIdx], toolCompleted: true, toolResult: typeof toolResult === 'string' ? toolResult : JSON.stringify(toolResult, null, 2) };
            }
            return msgs;
          });
          sseEventName = '';
          continue;
        }

        // テキストイベント（AI応答本文）
        if (parsed.text) {
          if (isInToolUse && !buffer) {
            // ツール実行後の最初のテキスト → 新しいメッセージバブルを作成
            setMessages(prev => {
              const msgs = [...prev];
              msgs.push({ id: crypto.randomUUID(), role: 'assistant', content: parsed.text });
              return msgs;
            });
            buffer = parsed.text;
            isInToolUse = false;
            toolIdx = -1;
          } else {
            // 通常のテキスト蓄積（ストリーミング表示）
            buffer += parsed.text;
            setMessages(prev => {
              const msgs = [...prev];
              msgs[msgs.length - 1] = { ...msgs[msgs.length - 1], content: buffer, isToolUsing: false };
              return msgs;
            });
          }
        }
        sseEventName = '';
      }
    }
    setLoading(false);
  };

  // フォーム送信
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    sendMessage(input);
  };

  // チャットUI
  return (
    <div className="container">
      {/* チャットヘッダー */}
      <header className="header">
        <div className="header-icon">▲</div>
        <div className="header-info">
          <h1 className="title">経費計算エージェント</h1>
          <p className="subtitle">● オンライン</p>
        </div>
      </header>

      <div className="message-area">
        <div className="message-container">
          {/* 初回表示: クイック例文 */}
          {messages.length === 0 && (
            <div className="examples">
              <p className="examples-label">例文をクリックして試してみてください</p>
              <div className="examples-list">
                {EXAMPLES.map(ex => (
                  <button key={ex} className="example-chip" onClick={() => sendMessage(ex)}>{ex}</button>
                ))}
              </div>
            </div>
          )}

          {/* メッセージ表示 */}
          {messages.map(msg => {
            // ツール実行行（インライン表示）
            if (msg.isToolUsing) {
              return (
                <div key={msg.id} className="message-row assistant">
                  <details className={`tool-card ${msg.toolCompleted ? 'completed' : 'active'}`} open={!msg.toolCompleted}>
                    <summary className="tool-summary">
                      <span className="tool-icon">{msg.toolCompleted ? '✓' : '⚡'}</span>
                      <span className={`tool-label ${msg.toolCompleted ? 'completed' : 'active'}`}>
                        {TOOL_LABELS[msg.toolName || ''] || msg.toolName}
                        {!msg.toolCompleted && '...'}
                      </span>
                    </summary>
                    {msg.toolInput != null && (
                      <div className="tool-detail">
                        <span className="tool-detail-label">入力:</span>
                        <pre className="tool-detail-code">{JSON.stringify(msg.toolInput, null, 2)}</pre>
                      </div>
                    )}
                    {msg.toolResult && (
                      <div className="tool-detail">
                        <span className="tool-detail-label">結果:</span>
                        <pre className="tool-detail-code">{msg.toolResult.length > 500 ? msg.toolResult.slice(0, 500) + '...' : msg.toolResult}</pre>
                      </div>
                    )}
                  </details>
                </div>
              );
            }

            // ユーザーメッセージ
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="message-row user">
                  <div className="bubble user">
                    {msg.content}
                  </div>
                </div>
              );
            }

            // エージェントメッセージ（アバター付き）
            return (
              <div key={msg.id} className="message-row assistant">
                <div className="agent-avatar">▲</div>
                <div className="bubble assistant">
                  {!msg.content && (
                    <span className="thinking">
                      <span className="thinking-dots">
                        <span></span>
                        <span></span>
                        <span></span>
                      </span>
                    </span>
                  )}
                  {msg.content && <ReactMarkdown>{msg.content}</ReactMarkdown>}
                </div>
              </div>
            );
          })}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* 入力エリア */}
      <div className="form-wrapper">
        <form onSubmit={handleSubmit} className="form">
          <input
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder="出張情報を入力してください..."
            disabled={loading}
            className="input"
          />
          <button type="submit" disabled={loading || !input.trim()} className="button">
            ↑
          </button>
        </form>
        <p className="hint-text">Enter で送信 — AIが経費規定の確認・計算・エビデンス取得を自動で行います</p>
      </div>
    </div>
  );
}

export default App;
