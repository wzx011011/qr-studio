import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react'
import { fetchMe, login as apiLogin, register as apiRegister, type AuthUser } from '@/api/auth'
import { getToken, setToken } from '@/lib/token'

interface AuthContextValue {
  user: AuthUser | null
  loading: boolean
  login: (email: string, password: string) => Promise<AuthUser>
  register: (name: string, email: string, password: string) => Promise<AuthUser>
  /** 微信扫码登录成功后写入 token+user */
  loginWithToken: (user: AuthUser, token: string) => void
  logout: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)

  // 启动时若有 token,恢复登录态
  useEffect(() => {
    if (!getToken()) {
      setLoading(false)
      return
    }
    fetchMe()
      .then(({ user }) => setUser(user))
      .catch(() => {
        setToken(null)
        setUser(null)
      })
      .finally(() => setLoading(false))
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const { user, token } = await apiLogin({ email, password })
    setToken(token)
    setUser(user)
    return user
  }, [])

  const register = useCallback(async (name: string, email: string, password: string) => {
    const { user, token } = await apiRegister({ name, email, password })
    setToken(token)
    setUser(user)
    return user
  }, [])

  const loginWithToken = useCallback((u: AuthUser, token: string) => {
    setToken(token)
    setUser(u)
  }, [])

  const logout = useCallback(() => {
    setToken(null)
    setUser(null)
  }, [])

  return (
    <AuthContext.Provider value={{ user, loading, login, register, loginWithToken, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth 必须在 AuthProvider 内使用')
  return ctx
}
