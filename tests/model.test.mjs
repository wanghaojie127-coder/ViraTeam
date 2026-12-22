import test from 'node:test'
import assert from 'node:assert/strict'
import { suite } from './client.mjs'
import { provider } from '../server/model.mjs'
import { randomUUID } from 'node:crypto'

const conf = () => ({
  VIRA_MODEL_URL: 'https://text.example/v1/',
  VIRA_MODEL_ID: 'my-model',
  VIRA_MODEL_KEY: randomUUID(),
  VIRA_MODEL_PRICE: 'Test only',
})
const task = { mode: 'model', agent: 'script', prompt: '按这款商品写一个短视频脚本', product: 0 }
test('provider requires explicit organisation access and an appropriate endpoint', () => {
  const env = conf(),
    who = { org: 'org1' }
  assert.equal(provider(env, who), null)
  env.VIRA_MODEL_ORGS = who.org
  assert.equal(provider(env, who).url, 'https://text.example/v1/chat/completions')
  assert.equal(provider(env, { ...who, demo: 1 }), null)
  env.VIRA_MODEL_URL = 'http://text.example/v1'
  assert.equal(provider(env, who), null)
  env.VIRA_MODEL_URL = 'http://127.0.0.1:9999/v1'
  assert.ok(provider(env, who))
})
test('preview, explicit approval, exact outgoing payload, single use, no credentials returned', async (t) => {
  const calls = []
  const { client, env } = await suite(t, {
    env: conf(),
    request: async (url, opts) => {
      calls.push({ url, opts })
      return Response.json({ choices: [{ message: { content: '已根据资料完成示范分镜' } }] })
    },
  })
  const a = client(),
    b = client()
  await a.register('models')
  await b.register('outsider')
  env.VIRA_MODEL_ORGS = a.org
  await b.call('preview', task, 403)
  const doc = (await a.call('asset', { name: '要求', body: '避免夸张，展示 {{商品}}', kind: 'doc' }))
    .result.id
  const args = { ...task, doc }
  const { result: p } = await a.call('preview', args)
  assert.equal(calls.length, 0)
  assert.equal(a.s.me.used, 0)
  const visible = JSON.stringify([p, a.s])
  assert.ok(!visible.includes(env.VIRA_MODEL_KEY))
  assert.match(JSON.stringify(p.body), /避免夸张，展示 5ml 香水分装瓶/)
  assert.doesNotMatch(JSON.stringify(p.body), /折叠旅行收纳包|@lily.example/)
  await a.call('task', args, 409)
  await a.call('task', { ...args, approval: p.token }, 409)
  const approved = { ...args, approval: p.token, confirm: true }
  await a.call('task', { ...approved, prompt: '改变任务' }, 409)
  assert.equal(calls.length, 0)
  await a.call('task', approved)
  assert.equal(calls.length, 1)
  assert.deepEqual(JSON.parse(calls[0].opts.body), p.body)
  assert.equal(calls[0].opts.headers.authorization, 'Bearer ' + env.VIRA_MODEL_KEY)
  assert.equal(a.s.messages[0].answer, '已根据资料完成示范分镜')
  assert.equal(a.s.me.used, 5)
  assert.equal(a.s.usage[0].status, 'done')
  await a.call('task', approved, 409)
  assert.equal(calls.length, 1)
})
test('provider failure refunds credits, does not log secrets or fabricate a fallback reply', async (t) => {
  const { client, env, db } = await suite(t, {
    env: conf(),
    request: async () => new Response('sensitive response body', { status: 503 }),
  })
  const c = client()
  await c.register('refund')
  env.VIRA_MODEL_ORGS = c.org
  let { result: p } = await c.call('preview', task)
  db.run('UPDATE approvals SET expires=0')
  await c.call('task', { ...task, confirm: true, approval: p.token }, 409)
  const fresh = await c.call('preview', task)
  const err = await c.call('task', { ...task, confirm: true, approval: fresh.result.token }, 502)
  assert.doesNotMatch(JSON.stringify(err), /sensitive/)
  await c.call('state')
  assert.equal(c.s.me.used, 0)
  assert.equal(c.s.messages.length, 0)
  assert.equal(c.s.usage[0].cost, 0)
  assert.equal(c.s.usage[0].status, 'failed')
})
