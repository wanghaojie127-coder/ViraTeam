import { costs } from '../shared/catalog.mjs'
import { id, makeToken, allowed, str, integer, visible, dataset } from './db.mjs'
import { prepare, localReport } from './reports.mjs'
import { callModel, previewModel, provider } from './model.mjs'

function context(db, who, data) {
  const input = {
    prompt: str(data.prompt, 6000, '任务'),
    product: data.product == null ? null : integer(data.product, 999),
  }
  for (const key of ['agent', 'doc', 'skill', 'thread']) if (data[key]) input[key] = str(data[key])
  const history = input.thread
    ? db.all(
        'SELECT * FROM messages WHERE org=? AND user=? AND thread=? ORDER BY created,rowid',
        who.org,
        who.user,
        input.thread
      )
    : []
  allowed(!input.thread || history.length, '会话不存在，请新建对话', 404)
  const products = dataset(db, who.org, 'products'),
    creators = dataset(db, who.org, 'creators')
  if (data.version) allowed(products.version === data.version, '商品数据已更新，请刷新后重新选择', 409)
  const assets = visible(db, who)
  try {
    return prepare({
      input,
      history,
      assets,
      products: products.rows,
      creators: creators.rows,
      exampleProducts: products.example,
      exampleCreators: creators.example,
    })
  } catch (err) {
    allowed(false, err.message)
  }
}
function reserve(db, who, ctx, mode) {
  const key = id(),
    cost = costs[mode]
  const ok = db.run(
    'UPDATE members SET used=used+? WHERE org=? AND user=? AND active=1 AND quota>=used+?',
    cost,
    who.org,
    who.user,
    cost
  )
  allowed(ok.changes, '可用积分不足，请联系管理员调整额度', 409)
  db.run(
    'INSERT INTO usage VALUES(?,?,?,?,?,?,?,?)',
    key,
    who.org,
    who.user,
    ctx.agent.name,
    mode,
    cost,
    Date.now(),
    'pending'
  )
  return key
}
function finish(db, who, ctx, key, answer, mode) {
  const thread = ctx.history.at(-1)?.thread ?? id(),
    message = id()
  if (ctx.history.length)
    allowed(
      db.one('SELECT 1 FROM messages WHERE org=? AND user=? AND thread=?', who.org, who.user, thread),
      '原对话已删除',
      409
    )
  allowed(
    db.run("UPDATE usage SET status='done' WHERE id=? AND status='pending'", key).changes,
    '任务已过期',
    409
  )
  const meta = {
    platform: ctx.product?.platform,
    refs: ctx.shared.map((x) => x.name),
    skill: ctx.skill?.id,
    doc: ctx.doc?.id,
    target: ctx.target.id,
    example: ctx.exampleProducts,
  }
  db.run(
    'INSERT INTO messages VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
    message,
    who.org,
    who.user,
    thread,
    ctx.agent.id,
    ctx.agent.name,
    ctx.prompt,
    answer,
    mode,
    ctx.product?.name ?? null,
    JSON.stringify(meta),
    Date.now()
  )
  return { thread, message }
}
function refund(db, key) {
  const entry = db.one("SELECT * FROM usage WHERE id=? AND status='pending'", key)
  if (!entry) return
  db.run("UPDATE usage SET status='failed',cost=0 WHERE id=?", key)
  db.run(
    'UPDATE members SET used=used-?,quota=CASE WHEN active=0 THEN quota-? ELSE quota END WHERE user=? AND org=?',
    entry.cost,
    entry.cost,
    entry.user,
    entry.org
  )
}
export function runLocal(db, who, data) {
  const ctx = context(db, who, data)
  allowed(
    ctx.product || !['listing', 'script', 'visual', 'prompt'].includes(ctx.target.id),
    '请选择商品或在任务中写出匹配的商品名。未扣除积分。'
  )
  const answer = localReport(ctx)
  allowed(answer.length <= 50000, '报告内容过长，请缩短输入或减少引用的资料。未扣除积分。')
  const key = reserve(db, who, ctx, 'local')
  return finish(db, who, ctx, key, answer, 'local')
}
export async function runTask(db, who, action, data, env, request) {
  if (action !== 'preview' && data.mode === 'local') return db.atomic(() => runLocal(db, who, data))
  allowed(data.mode === 'model', '没有选择运行模式')
  const model = provider(env, who)
  const ctx = context(db, who, data)
  const preview = previewModel(model, ctx, who)
  if (action === 'preview') {
    const token = makeToken()
    db.run(
      'INSERT OR REPLACE INTO approvals VALUES(?,?,?,?,?)',
      who.org,
      who.user,
      token,
      preview.fingerprint,
      Date.now() + 5 * 60000
    )
    return { model: preview.model, body: preview.body, token }
  }
  const key = db.atomic(() => {
    allowed(
      data.confirm === true &&
        typeof data.approval === 'string' &&
        db.run(
          'DELETE FROM approvals WHERE org=? AND user=? AND token=? AND fingerprint=? AND expires>?',
          who.org,
          who.user,
          data.approval,
          preview.fingerprint,
          Date.now()
        ).changes,
      '请求内容已变化、已提交或已过期，请重新预览确认',
      409
    )
    return reserve(db, who, ctx, 'model')
  })
  try {
    const answer = await callModel(preview, env, request)
    return db.atomic(() => finish(db, who, ctx, key, answer, 'model'))
  } catch (err) {
    db.atomic(() => refund(db, key))
    throw err
  }
}
// Only expressly scheduled local reports are eligible. No third-party calls.
export function tick(db, now = Date.now()) {
  db.atomic(() => {
    for (const row of db.all(
      "SELECT id FROM usage WHERE status='pending' AND created<?",
      now - 10 * 60000
    ))
      refund(db, row.id)
    db.run('DELETE FROM sessions WHERE expires<=?', now)
    db.run('DELETE FROM invites WHERE expires<=?', now)
    db.run('DELETE FROM approvals WHERE expires<=?', now)
    const expired = db.all(
      'SELECT id FROM orgs WHERE demo=1 AND NOT EXISTS(SELECT 1 FROM sessions WHERE sessions.org=orgs.id)'
    )
    for (const { id: key } of expired) db.run('DELETE FROM orgs WHERE id=?', key)
    if (expired.length)
      db.run(
        'DELETE FROM users WHERE demo=1 AND NOT EXISTS(SELECT 1 FROM members WHERE members.user=users.id)'
      )
  })
  for (const task of db.all('SELECT id FROM routines WHERE enabled=1 AND due<=? LIMIT 50', now)) {
    try {
      db.atomic(() => {
        const r = db.one('SELECT * FROM routines WHERE id=? AND enabled=1 AND due<=?', task.id, now)
        if (!r) return
        const who = db.one('SELECT * FROM members WHERE org=? AND user=? AND active=1', r.org, r.user)
        allowed(who, '成员未启用')
        const result = runLocal(db, who, r)
        const period = r.days * 86400000
        db.run(
          'UPDATE routines SET due=?,last=? WHERE id=?',
          r.due + (Math.floor((now - r.due) / period) + 1) * period,
          result.thread,
          r.id
        )
      })
    } catch (err) {
      db.run(
        'UPDATE routines SET enabled=0,last=? WHERE id=?',
        '!' + (err.status ? err.message : '运行失败'),
        task.id
      )
    }
  }
}
