import { env } from '../env'

/** AI 是否已配置(未配置时前端隐藏入口) */
export function aiEnabled(): boolean {
  return !!env.AI_API_KEY
}

interface ChatMsg {
  role: 'system' | 'user' | 'assistant'
  content: string
}

/**
 * OpenAI 兼容 chat 调用(GLM 等)。失败抛错, 调用方自行降级。
 */
export async function aiChat(messages: ChatMsg[], maxTokens = 500): Promise<string> {
  const res = await fetch(`${env.AI_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${env.AI_API_KEY}`,
    },
    body: JSON.stringify({
      model: env.AI_MODEL,
      messages,
      max_tokens: maxTokens,
      temperature: 0.7,
    }),
    signal: AbortSignal.timeout(30000),
  })
  if (!res.ok) {
    throw new Error(`AI 接口错误 ${res.status}`)
  }
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] }
  const text = data.choices?.[0]?.message?.content
  if (!text) throw new Error('AI 返回为空')
  return text
}

/** 简单内存限频: 每 IP 每分钟 N 次(公开 AI 接口防滥用) */
const rateMap = new Map<string, number[]>()
export function rateLimit(key: string, perMinute = 6): boolean {
  const now = Date.now()
  const arr = (rateMap.get(key) ?? []).filter((t) => now - t < 60_000)
  if (arr.length >= perMinute) {
    rateMap.set(key, arr)
    return false
  }
  arr.push(now)
  rateMap.set(key, arr)
  return true
}

/**
 * 视觉模型调用(图片审核等): OpenAI 兼容 multimodal 格式。
 * imageDataUrl: data:image/jpeg;base64,...
 */
export async function aiChatVision(imageDataUrl: string, prompt: string, maxTokens = 200): Promise<string> {
  const res = await fetch(`${env.AI_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${env.AI_API_KEY}`,
    },
    body: JSON.stringify({
      model: env.AI_VISION_MODEL,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image_url', image_url: { url: imageDataUrl } },
            { type: 'text', text: prompt },
          ],
        },
      ],
      max_tokens: maxTokens,
      temperature: 0.1,
    }),
    signal: AbortSignal.timeout(30000),
  })
  if (!res.ok) throw new Error(`AI 视觉接口错误 ${res.status}`)
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] }
  const text = data.choices?.[0]?.message?.content
  if (!text) throw new Error('AI 视觉返回为空')
  return text
}
