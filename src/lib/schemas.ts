import { z } from 'zod'

export const loginSchema = z.object({
  email: z.string().email('请输入有效的邮箱'),
  password: z.string().min(8, '密码至少 8 位'),
})

export const registerSchema = loginSchema.extend({
  name: z.string().min(1, '请输入昵称').max(40, '昵称过长'),
})

export type LoginValues = z.infer<typeof loginSchema>
export type RegisterValues = z.infer<typeof registerSchema>
