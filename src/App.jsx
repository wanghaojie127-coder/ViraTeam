import { useEffect, useState, useRef, useCallback, lazy, Suspense } from 'react'
import { CheckCircle2, CircleAlert, X } from 'lucide-react'
import { Context, Modal, Spin } from './common.jsx'
import { Website, Login } from './Website.jsx'
const Workspace = lazy(() => import('./Workspace.jsx'))
const currentPath = () => location.pathname + location.search + location.hash
export function App() {
  const [route, setRoute] = useState(currentPath)
  const [session, setSession] = useState(null),
    [ready, setReady] = useState(false)
  const [toast, setToast] = useState(null),
    [opening, setOpening] = useState(false)
  const [confirmBox, ask] = useState(null),
    [failure, setFailure] = useState('')
  const timer = useRef(null),
    sequence = useRef(0)
  const path = route.split(/[?#]/)[0]
  const query = new URLSearchParams(route.split('?')[1]?.split('#')[0])
  const go = useCallback((url, replace = false) => {
    if (!url.startsWith('/') || url.startsWith('//')) return
    if (currentPath() !== url) history[replace ? 'replaceState' : 'pushState'](null, '', url)
    setRoute(url)
    requestAnimationFrame(() => {
      const hash = url.split('#')[1]
      if (hash)
        document.getElementById(hash)?.scrollIntoView({
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        })
      else window.scrollTo(0, 0)
    })
  }, [])
  const say = useCallback((message, bad = false) => {
    clearTimeout(timer.current)
    setToast({ message, bad })
    timer.current = setTimeout(() => setToast(null), bad ? 5500 : 3000)
  }, [])
  const confirm = useCallback(
    (title, description, button = '确认') =>
      new Promise((resolve) => ask({ title, description, button, resolve })),
    []
  )
  const act = useCallback(
    async (action, data = {}) => {
      const run = ++sequence.current
      let response, body
      try {
        response = await fetch(
          '/api/' + action,
          action === 'state'
            ? { cache: 'no-store' }
            : {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ ...data, org: session?.me.org }),
              }
        )
        body = await response.json()
      } catch {
        throw Error('无法连接 ViraTeam 服务，请检查本地服务是否运行。')
      }
      if (!response.ok) {
        if (response.status === 401 && action !== 'login') {
          setSession(null)
          go('/login', true)
        }
        throw Error(body.error || '操作未完成')
      }
      if (run === sequence.current || action !== 'state') {
        setSession(body.state)
        setFailure('')
        setReady(true)
      }
      return body.result
    },
    [session?.me.org, go]
  )
  const refresh = useCallback(async () => {
    const expected = sequence.current + 1
    try {
      await act('state')
      return true
    } catch (e) {
      if (expected === sequence.current) {
        setFailure(e.message)
        setReady(true)
        say(e.message, true)
      }
      return false
    }
  }, [act, say])
  useEffect(() => {
    refresh()
    const pop = () => setRoute(currentPath())
    window.addEventListener('popstate', pop)
    window.addEventListener('hashchange', pop)
    return () => {
      window.removeEventListener('popstate', pop)
      window.removeEventListener('hashchange', pop)
    }
  }, [refresh])
  useEffect(() => {
    if (ready && location.hash)
      requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView())
  }, [ready])
  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState === 'visible' && !document.querySelector('dialog[open]')) refresh()
    }
    document.addEventListener('visibilitychange', onFocus)
    return () => document.removeEventListener('visibilitychange', onFocus)
  }, [refresh])
  async function enter(destination) {
    if (opening) return
    setOpening(true)
    try {
      if (!session) await act('demo')
      go(destination)
    } catch (e) {
      say(e.message, true)
    } finally {
      setOpening(false)
    }
  }
  const app = /^\/(app|admin)(\/|$)/.test(path)
  useEffect(() => {
    if (app && ready && !session && !failure) go('/login', true)
  }, [app, session, ready, go, failure])
  useEffect(() => {
    document.title =
      (path === '/login'
        ? '登录'
        : path === '/register'
          ? '创建账号'
          : path === '/pricing'
            ? '版本与费用'
            : path.startsWith('/admin')
              ? '组织管理后台'
              : app
                ? '跨境电商工作台'
                : '企业版 · 跨境电商 AI 数字助理') + ' | ViraTeam'
  }, [path, app])
  const loading = (
    <div className="loader">
      <Spin />
      正在打开工作台
    </div>
  )
  const answer = (ok) => {
    confirmBox.resolve(ok)
    ask(null)
  }
  return (
    <Context.Provider
      value={{ route, path, query, go, session, act, say, opening, enter, refresh, confirm }}
    >
      {app ? (
        session ? (
          <Suspense fallback={loading}>
            <Workspace key={session.me.user + session.me.org} />
          </Suspense>
        ) : failure ? (
          <div className="loader">
            {failure}
            <button className="btn" onClick={refresh}>
              重试
            </button>
          </div>
        ) : (
          loading
        )
      ) : ['/login', '/register'].includes(path) ? (
        <Login register={path === '/register'} key={path} />
      ) : (
        <Website path={path} />
      )}
      {confirmBox && (
        <Modal title={confirmBox.title} close={() => answer(false)}>
          <p className="sub">{confirmBox.description}</p>
          <div className="actions">
            <button className="btn" onClick={() => answer(false)}>
              取消
            </button>
            <button className="btn primary" onClick={() => answer(true)}>
              {confirmBox.button}
            </button>
          </div>
        </Modal>
      )}
      {toast && (
        <div className={'toast' + (toast.bad ? ' bad' : '')} role="status">
          {toast.bad ? <CircleAlert /> : <CheckCircle2 />}
          <span>{toast.message}</span>
          <button className="icon" aria-label="关闭提示" onClick={() => setToast(null)}>
            <X />
          </button>
        </div>
      )}
    </Context.Provider>
  )
}
