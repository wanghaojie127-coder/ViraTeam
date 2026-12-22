import {
  connect,
  makeToken,
  digest,
  id,
  allowed,
  str,
  hashPassword,
  makeOrg,
  current,
  snapshot,
} from './db.mjs'
import { operate, join } from './operations.mjs'
import { provider } from './model.mjs'
import { runTask, tick } from './tasks.mjs'

async function readJson(req) {
  allowed(req.headers['content-type']?.split(';')[0] === 'application/json', '请使用 JSON 提交', 415)
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    allowed(size <= 1600000, '内容过大', 413)
    chunks.push(chunk)
  }
  let data
  try {
    data = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {}
  allowed(data && typeof data === 'object' && !Array.isArray(data), '请求格式有误')
  return data
}
async function login(db, action, data, issue) {
  if (action === 'demo')
    return db.atomic(() => {
      const user = id()
      db.run("INSERT INTO users(id,name,demo) VALUES(?,'叶舟',1)", user)
      return issue(user, makeOrg(db, user, '星屿出海 · 体验团队', true))
    })
  const account = str(data.account, 48, '账号').toLowerCase()
  allowed(/^[a-z0-9._@-]{3,48}$/.test(account), '账号应为 3–48 位字母、数字或 . _ - @')
  allowed(
    typeof data.password === 'string' && data.password.trim().length >= 8 && data.password.length <= 128,
    '请输入 8–128 位密码'
  )
  if (action === 'register') {
    const name = str(data.name, 24, '显示名称'),
      organization = str(data.organization, 48, '组织名称或邀请码')
    const secret = await hashPassword(data.password)
    return db.atomic(() => {
      allowed(
        !db.one('SELECT id FROM users WHERE account=?', account),
        '当前账号已注册，请直接登录',
        409
      )
      const user = id()
      db.run('INSERT INTO users(id,account,secret,name) VALUES(?,?,?,?)', user, account, secret, name)
      const org = /^VT-/i.test(organization)
        ? join(db, user, organization)
        : makeOrg(db, user, organization)
      return issue(user, org)
    })
  }
  const u = db.one('SELECT id,secret FROM users WHERE account=?', account)
  const valid = await hashPassword(data.password, u?.secret)
  allowed(u && valid === true, '账号或密码不正确', 401)
  const member = db.one('SELECT org FROM members WHERE user=? AND active=1 ORDER BY rowid LIMIT 1', u.id)
  allowed(member, '账号没有启用的组织，请联系管理员', 403)
  return db.atomic(() => issue(u.id, member.org))
}
export function createApi({
  path,
  env = process.env,
  request,
  schedule = true,
  db = connect(path ?? env.VIRA_DATABASE),
} = {}) {
  const attempts = new Map()
  const timer = schedule
    ? setInterval(() => {
        try {
          tick(db)
        } catch {
          console.error('本地任务检查失败，请检查数据库状态')
        }
      }, 30000)
    : null
  timer?.unref()
  function state(token) {
    const who = current(db, token)
    return snapshot(db, who, provider(env, who))
  }
  const handle = async (req, res, next) => {
    const url = req.url.split('?')[0]
    if (!url.startsWith('/api/')) return next()
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    try {
      const host = req.headers.host
      const origins = ['http://' + host, 'https://' + host]
      allowed(
        ['localhost', '127.0.0.1', '[::1]'].includes(new URL('http://' + host).hostname) ||
          host === env.VIRA_PUBLIC_HOST,
        '服务地址未获允许',
        403
      )
      allowed(!req.headers.origin || origins.includes(req.headers.origin), '仅允许同源请求', 403)
      allowed(
        !req.headers['sec-fetch-site'] ||
          ['none', 'same-origin'].includes(req.headers['sec-fetch-site']),
        '请求来源无效',
        403
      )
      const key = req.headers.cookie?.match(/(?:^|;\s*)vira_session=([^;]+)/)?.[1] || ''
      let token = digest(key),
        result
      const cookie = (value, max) =>
        res.setHeader(
          'Set-Cookie',
          'vira_session=' +
            value +
            '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' +
            max +
            (env.VIRA_SECURE_COOKIE === '1' ? '; Secure' : '')
        )
      const action = url.slice(5)
      if (action === 'state' && req.method === 'GET') {
        res.end(JSON.stringify({ state: state(token) }))
        return
      }
      allowed(req.method === 'POST', '该地址只接受 POST', 405)
      const data = await readJson(req)
      if (['demo', 'register', 'login'].includes(action)) {
        const ip = req.socket.remoteAddress
        const hits = (attempts.get(ip) || []).filter((t) => t > Date.now() - 60000)
        allowed(hits.length < 30, '操作过于频繁，请一分钟后再试', 429)
        attempts.set(ip, [...hits, Date.now()])
        if (action !== 'demo' || !current(db, token)) {
          await login(db, action, data, (user, org) => {
            db.run('DELETE FROM sessions WHERE token=?', token)
            const fresh = makeToken(),
              ttl = action === 'demo' ? 86400 : 604800
            token = digest(fresh)
            db.run('INSERT INTO sessions VALUES(?,?,?,?)', token, user, org, Date.now() + ttl * 1000)
            cookie(fresh, ttl)
          })
        }
      } else if (action === 'logout') {
        db.run('DELETE FROM sessions WHERE token=?', token)
        cookie('', 0)
      } else {
        const who = current(db, token)
        allowed(who, '登录已过期，请重新登录', 401)
        allowed(data.org === who.org, '当前组织已切换，请刷新后重试', 409)
        result = ['task', 'preview'].includes(action)
          ? await runTask(db, who, action, data, env, request)
          : db.atomic(() => operate(db, who, action, data, token))
      }
      res.end(JSON.stringify({ state: state(token), result: result ?? null }))
    } catch (err) {
      res.statusCode = err.status || 500
      if (!err.status) console.error('API failure:', err.code || err.name, err.stack?.split('\n')[1])
      res.end(JSON.stringify({ error: err.status ? err.message : '服务暂时不可用，请稍后重试' }))
    }
  }
  return {
    handle,
    close: () => {
      clearInterval(timer)
      db.close()
    },
    db,
  }
}
