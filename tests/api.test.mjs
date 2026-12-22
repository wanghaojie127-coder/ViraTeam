import assert from 'node:assert/strict'
import test from 'node:test'
import { suite } from './client.mjs'
import { tick } from '../server/tasks.mjs'
import { sampleRows } from '../shared/catalog.mjs'
const local = { mode: 'local', prompt: '按贡献利润选前三名', agent: 'scout' }
const teamDoc = { kind: 'doc', visibility: 'team', name: '上新规范', body: '先核对容量' }
test('register, login, resume session and logout; reject cross-origin actions', async (t) => {
  const { client } = await suite(t),
    a = client()
  await a.call('state')
  assert.equal(a.s, null)
  await a.call('demo', {}, 403, { origin: 'https://another.example' })
  await a.call('register', {}, 415, { 'content-type': 'text/plain' })
  await a.call('task', local, 401)
  await a.register('owner')
  const id = a.id
  assert.equal(a.s.me.role, 'owner')
  await a.call('task', local)
  await a.call('logout')
  assert.equal(a.s, null)
  await a.call('login', { account: 'owner', password: a.password })
  assert.equal(a.id, id)
  assert.equal(a.s.messages.length, 1)
  assert.equal(a.s.me.used, 1)
  await a.call('state')
  assert.equal(a.id, id)
})
test('demo spaces are separate, do not consume external services or invite real users', async (t) => {
  const { client, db } = await suite(t),
    a = client(),
    b = client()
  await a.call('demo')
  await b.call('demo')
  assert.notEqual(a.org, b.org)
  assert.equal(a.s.members.length, 4)
  assert.equal(a.s.products.rows.length, 8)
  await a.call('task', local)
  await b.call('state')
  assert.equal(b.s.messages.length, 0)
  await a.call('invite', { department: '运营部' }, 400)
  await a.call('organization', { create: 'new' }, 400)
  await a.call('preview', { ...local, mode: 'model' }, 403)
  const org = a.org
  await a.call('logout')
  tick(db)
  assert.equal(db.one('SELECT * FROM orgs WHERE id=?', org), undefined)
  assert.equal(db.one('SELECT count(*) n FROM orgs').n, 1)
})
test('one-time invites, shared assets, department authorisation and isolated conversation history', async (t) => {
  const { client } = await suite(t),
    owner = client(),
    member = client(),
    other = client()
  await owner.register('lead')
  const invite = await owner.call('invite', { department: '运营部' })
  const code = invite.result.code
  await member.register('member', code)
  await other.register('other', code, 400)
  await other.register('other', '外部团队')
  assert.equal(member.org, owner.org)
  assert.notEqual(other.org, owner.org)
  assert.equal(member.s.me.quota, 200)
  await member.call('invite', { department: '运营部' }, 403)
  await member.call('member', { user: member.id, role: 'owner' }, 403)
  await member.call('settings', { budget: 10, seats: 1 }, 403)
  await member.call('asset', teamDoc, 403)
  const draft = (await member.call('asset', { ...teamDoc, visibility: 'draft' })).result.id
  await member.call('task', { ...local, doc: draft }, 400)
  await owner.call('state')
  assert.ok(owner.s.assets.find((a) => a.id === draft))
  await owner.call('asset', { ...teamDoc, id: draft, department: '设计部' })
  await member.call('state')
  assert.ok(!member.s.assets.length)
  await member.call('task', { ...local, doc: draft }, 400)
  await owner.call('asset', { ...teamDoc, id: draft, department: '运营部' })
  const personal = (await owner.call('asset', { ...teamDoc, name: '内部笔记', visibility: 'personal' }))
    .result.id
  await member.call('state')
  assert.equal(member.s.assets.length, 1)
  await member.call('task', { ...local, doc: personal }, 400)
  await member.call('delete-asset', { id: draft }, 403)
  await other.call('task', { ...local, doc: draft }, 400)
  await other.call('asset', { id: draft, ...teamDoc }, 404)
  const msg = (await member.call('task', { ...local, doc: draft })).result
  assert.match(member.s.messages[0].answer, /先核对容量/)
  await owner.call('state')
  assert.equal(owner.s.messages.length, 0)
  assert.equal(owner.s.usage.length, 1)
  await owner.call('edit', { id: msg.message, body: 'new' }, 404)
  await owner.call('delete-thread', { id: msg.thread }, 404)
  await member.call('edit', { id: msg.message, body: '经复核的草稿' })
  await member.call('share', { id: msg.message, title: '成果', body: '已核对' })
  await member.call('delete-thread', { id: msg.thread })
  await owner.call('state')
  await other.call('state')
  assert.equal(owner.s.results[0].body, '已核对')
  assert.equal(other.s.results.length, 0)
  await other.call('withdraw', { id: owner.s.results[0].id }, 403)
  await owner.call('withdraw', { id: owner.s.results[0].id })
  assert.equal(owner.s.results.length, 0)
})
test('org switching rejects stale requests and hides other team data', async (t) => {
  const { client } = await suite(t),
    a = client(),
    b = client()
  await a.register('ownerA')
  await b.register('ownerB')
  await b.call('task', local)
  const old = b.org
  const { result } = await a.call('invite', { department: '设计部' })
  await b.call('organization', { code: result.code })
  assert.equal(b.org, a.org)
  assert.equal(b.s.messages.length, 0)
  await b.call('task', { org: old, ...local }, 409)
  await b.call('organization', { id: old })
  assert.equal(b.s.messages.length, 1)
  assert.equal(b.s.spaces.length, 2)
  await a.call('organization', { id: old }, 403)
})
test('allocation cannot overdraw, disabled users lose access and unused credits return', async (t) => {
  const { client } = await suite(t),
    a = client(),
    b = client()
  await a.register('staffA')
  const { result } = await a.call('invite', { department: '运营部' })
  await b.register('staffB', result.code)
  await a.call('member', { user: b.id, quota: 9000 }, 400)
  await a.call('member', { user: b.id, quota: 1 })
  await a.call('settings', { name: 'Alpha', budget: 2999, seats: 2 }, 400)
  await a.call('settings', { name: 'Alpha', budget: 3001, seats: 1 }, 400)
  await a.call('settings', { name: 'Alpha', budget: 3001, seats: 2 })
  await a.call('member', { user: a.id, active: false }, 400)
  await a.call('invite', { department: '设计部' }, 400)
  await b.call('task', local)
  await b.call('task', local, 409)
  await a.call('member', { user: b.id, quota: 0 }, 400)
  await a.call('member', { user: b.id, active: false })
  assert.equal(a.s.summary.seats, 1)
  assert.equal(a.s.summary.assigned, 3001)
  await b.call('state')
  assert.equal(b.s, null)
})
test('imported numbers drive reports, stale data updates are rejected', async (t) => {
  const { client } = await suite(t),
    a = client()
  await a.call('demo')
  const version = a.s.products.version
  const data = {
    name: '小样.csv',
    type: 'products',
    version,
    rows: [['商品甲', 'Store', 10, 5, 6, 5, 4, 1, 400, '', '', '']],
  }
  await a.call('dataset', { ...data, rows: [[]] }, 400)
  await a.call('dataset', data)
  assert.equal(a.s.products.example, false)
  await a.call('dataset', data, 409)
  await a.call('task', { ...local, version }, 409)
  await a.call('task', local)
  assert.match(a.s.messages[0].answer, /25\.00/)
  assert.doesNotMatch(a.s.messages[0].answer, /香水/)
  await a.call('dataset', { type: 'products', version: a.s.products.version, reset: true })
  assert.deepEqual(a.s.products.rows, sampleRows)
  await a.call('lead', { name: '测试', product: '小样', stage: '待联系', notes: '先核实' })
  await a.call('lead', { name: '测试', product: '小样', stage: '待联系', notes: '重复' }, 400)
  const record = a.s.leads.find((x) => x.name === '测试')
  await a.call('lead', { ...record, stage: '已回复' })
  assert.equal(a.s.leads.find((x) => x.id === record.id).stage, '已回复')
  await a.call('delete-lead', { id: record.id })
})
test('a simulated clock skips missed dates, stores one report and respects pause', async (t) => {
  const { client, db } = await suite(t),
    a = client()
  await a.register('routine')
  const due = Date.now() + 100000,
    day = 86400000
  await a.call('routine', { title: '周报', agent: 'insight', prompt: '汇总', days: 7, due })
  tick(db, due - 1)
  await a.call('state')
  assert.equal(a.s.messages.length, 0)
  tick(db, due + 14 * day)
  tick(db, due + 14 * day)
  await a.call('state')
  assert.equal(a.s, null)
  await a.call('login', { account: 'routine', password: a.password })
  assert.equal(a.s.messages.length, 1)
  assert.equal(a.s.routines[0].last, a.s.messages[0].thread)
  assert.equal(a.s.routines[0].due, due + 21 * day)
  await a.call('toggle-routine', { id: a.s.routines[0].id })
  tick(db, due + 22 * day)
  await a.call('login', { account: 'routine', password: a.password })
  assert.equal(a.s.messages.length, 1)
})
test('incomplete creative requests do not consume quota; switching from one SKU to the full table works', async (t) => {
  const { client } = await suite(t),
    a = client()
  await a.call('demo')
  const before = a.s.me.used
  await a.call('task', { ...local, agent: 'listing', prompt: '写英文标题' }, 400)
  await a.call('state')
  assert.equal(a.s.me.used, before)
  assert.equal(a.s.messages.length, 0)
  const { result } = await a.call('task', {
    ...local,
    agent: 'listing',
    prompt: '写英文标题',
    product: 6,
  })
  assert.match(a.s.messages[0].answer, /Canvas Tote Bag/)
  assert.equal(a.s.messages[0].context.platform, 'Amazon')
  await a.call('task', { ...local, thread: result.thread, product: null, prompt: '分析全部商品的利润' })
  assert.match(a.s.messages[1].answer, /24,933.50/)
  assert.equal(a.s.me.used, before + 2)
})
