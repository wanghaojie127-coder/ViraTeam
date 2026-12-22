import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'

async function serve(t, folder) {
  const child = spawn(process.execPath, ['server/start.mjs'], {
    env: {
      ...process.env,
      VIRA_HOST: '127.0.0.1',
      PORT: '0',
      VIRA_DATABASE: join(folder, 'store.sqlite'),
      VIRA_SECURE_COOKIE: '0',
      VIRA_PUBLIC_HOST: '',
      VIRA_MODEL_ID: '',
      VIRA_MODEL_KEY: '',
      VIRA_MODEL_ORGS: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const stop = async () => {
    if (child.exitCode !== null || child.signalCode) return
    const closed = once(child, 'exit')
    child.kill()
    await closed
  }
  t.after(stop)
  let problem = ''
  child.stderr.on('data', (part) => {
    problem += part
  })
  const base = await new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', () => reject(new Error('local server stopped: ' + problem)))
    child.stdout.on('data', (data) => {
      const url = /http:\/\/127\.0\.0\.1:\d+/.exec(String(data))
      if (url) resolve(url[0])
    })
  })
  return { base, stop }
}

test(
  'built site serves every entry, local art and sample files alongside the API',
  { timeout: 15000 },
  async (t) => {
    const { base } = await serve(t, await temporary(t))
    const routes = [
      '/',
      '/enterprise',
      '/login',
      '/register',
      '/pricing',
      '/app/agents',
      '/app/chat',
      '/app/skills',
      '/app/data',
      '/app/knowledge',
      '/app/results',
      '/app/routines',
      '/app/creators',
      '/admin',
      '/admin/members',
      '/admin/budget',
      '/admin/assets',
      '/admin/usage',
      '/admin/logs',
      '/admin/settings',
    ]
    for (const route of routes) {
      const r = await fetch(base + route, { headers: { accept: 'text/html' } })
      assert.equal(r.status, 200, route)
      assert.match(r.headers.get('content-type'), /text\/html/)
      assert.match(await r.text(), /id="root"/)
      assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/)
    }
    for (const file of [
      'team.jpg',
      'bot.png',
      'avatars.jpg',
      'sop.jpg',
      'credits.jpg',
      'outputs.jpg',
      'security.jpg',
      'knowledge.jpg',
    ]) {
      const r = await fetch(base + '/images/' + file)
      assert.match(r.headers.get('content-type'), /^image\//)
      assert.ok((await r.arrayBuffer()).byteLength > 10000)
    }
    for (const file of ['products', 'creators']) {
      const r = await fetch(base + '/samples/' + file + '.csv')
      assert.match(r.headers.get('content-type'), /^text\/csv/)
      assert.ok((await r.text()).includes('类目'))
    }
    const initial = await fetch(base + '/api/state')
    assert.equal(initial.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await initial.json(), { state: null })
    assert.equal((await fetch(base + '/assets/absent.js')).status, 404)
  }
)

async function temporary(t) {
  const folder = await mkdtemp(join(tmpdir(), 'virateam-test-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  return folder
}

test(
  'registered sessions and private reports survive a restart of the built service',
  { timeout: 15000 },
  async (t) => {
    const folder = await temporary(t)
    const first = await serve(t, folder)
    const options = { method: 'POST', headers: { 'content-type': 'application/json' } }
    const register = await fetch(first.base + '/api/register', {
      ...options,
      body: JSON.stringify({
        account: 'test',
        password: randomUUID(),
        name: '临时用户',
        organization: '测试团队',
      }),
    })
    assert.equal(register.status, 200)
    const { state } = await register.json(),
      cookie = register.headers.get('set-cookie').split(';')[0]
    const result = await fetch(first.base + '/api/task', {
      ...options,
      headers: { ...options.headers, cookie },
      body: JSON.stringify({ mode: 'local', agent: 'insight', prompt: '经营分析', org: state.me.org }),
    })
    assert.equal(result.status, 200)
    const firstState = (await result.json()).state
    assert.match(firstState.messages[0].answer, /24,933\.50/)
    await first.stop()
    const second = await serve(t, folder)
    const after = await fetch(second.base + '/api/state', { headers: { cookie } })
    const restored = (await after.json()).state
    assert.equal(restored.me.user, state.me.user)
    assert.equal(restored.me.used, 1)
    assert.deepEqual(restored.messages, firstState.messages)
    assert.equal(restored.model, null)
  }
)
