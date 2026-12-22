import { createServer } from 'node:http'
import { once } from 'node:events'
import { createApi } from '../server/api.mjs'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

export async function suite(t, options = {}) {
  const env = options.env || {}
  const api = createApi({
    env,
    path: ':memory:',
    schedule: false,
    request: async () => {
      throw Error('Unexpected external call')
    },
    ...options,
  })
  const server = createServer(api.handle)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  t.after(async () => {
    server.close()
    await once(server, 'close')
    api.close()
  })
  function client() {
    let cookie = '',
      state = null
    async function apiCall(action, payload = {}, code = 200, headers = {}) {
      const response = await fetch(base + '/api/' + action, {
        method: action === 'state' ? 'GET' : 'POST',
        headers: { 'content-type': 'application/json', cookie, origin: base, ...headers },
        body: action === 'state' ? undefined : JSON.stringify({ org: state?.me.org, ...payload }),
      })
      const json = await response.json()
      assert.equal(response.status, code, action + ' ' + (json.error || ''))
      const set = response.headers.get('set-cookie')
      if (set) {
        assert.ok(set.includes('HttpOnly') && set.includes('SameSite=Lax'))
        cookie = set.split(';')[0]
      }
      if (Object.hasOwn(json, 'state')) state = json.state
      assert.ok(!JSON.stringify(json).includes('"secret"'))
      return json
    }
    const password = randomUUID()
    const register = async (name, organization = '测试组织', code = 200) =>
      apiCall('register', { name, account: name, password, organization }, code)
    return {
      call: apiCall,
      register,
      password,
      get s() {
        return state
      },
      get id() {
        return state?.me.user
      },
      get org() {
        return state?.me.org
      },
    }
  }
  return { client, db: api.db, env, base }
}
