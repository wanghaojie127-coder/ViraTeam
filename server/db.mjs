import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { randomBytes, createHash, randomUUID, timingSafeEqual, scrypt as derive } from 'node:crypto'
import { promisify } from 'node:util'
import { sampleRows, sampleCreators } from '../shared/catalog.mjs'
const scrypt = promisify(derive)
export const id = () => randomUUID()
export const digest = (value) => createHash('sha256').update(value).digest('hex')
export const makeToken = () => randomBytes(32).toString('base64url')
export const allowed = (condition, message, status = 400) => {
  if (!condition) throw Object.assign(new Error(message), { status })
}
export function str(v, max = 80, label = '名称', optional = false) {
  allowed(
    typeof v === 'string' && v.trim().length <= max && (optional || v.trim()) && !v.includes('\0'),
    label + '应为 ' + (optional ? '0' : '1') + '–' + max + ' 个字符'
  )
  return v.trim()
}
export function integer(value, max = 10000000) {
  allowed(
    (typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value))) &&
      Number.isInteger(+value) &&
      +value >= 0 &&
      +value <= max,
    '请填写 0–' + max + ' 之间的整数'
  )
  return +value
}
export async function hashPassword(password, old) {
  const salt = old ? old.split('.')[0] : randomBytes(16).toString('hex')
  const val = await scrypt(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
  if (old) return timingSafeEqual(Buffer.from(old.split('.')[1], 'hex'), val)
  return salt + '.' + val.toString('hex')
}
export function connect(path = '.data/virateam.sqlite') {
  if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(path)
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, account TEXT UNIQUE, secret TEXT, name TEXT NOT NULL, demo INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS orgs(id TEXT PRIMARY KEY,name TEXT NOT NULL, budget INTEGER NOT NULL, seats INTEGER NOT NULL, departments TEXT NOT NULL,demo INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS members(org TEXT REFERENCES orgs(id) ON DELETE CASCADE, user TEXT REFERENCES users(id) ON DELETE CASCADE,role TEXT NOT NULL,department TEXT NOT NULL,quota INTEGER NOT NULL,used INTEGER DEFAULT 0,active INTEGER DEFAULT 1,PRIMARY KEY(org,user));
 CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user TEXT REFERENCES users(id) ON DELETE CASCADE,org TEXT REFERENCES orgs(id) ON DELETE CASCADE,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS invites(id TEXT PRIMARY KEY,org TEXT REFERENCES orgs(id) ON DELETE CASCADE,department TEXT NOT NULL,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS assets(id TEXT PRIMARY KEY,org TEXT REFERENCES orgs(id) ON DELETE CASCADE,author TEXT NOT NULL,kind TEXT NOT NULL,name TEXT NOT NULL,body TEXT NOT NULL,target TEXT,visibility TEXT NOT NULL,department TEXT,updated INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS datasets(org TEXT REFERENCES orgs(id) ON DELETE CASCADE,type TEXT NOT NULL,name TEXT NOT NULL,body TEXT NOT NULL,updated INTEGER NOT NULL,PRIMARY KEY(org,type));
 CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY,org TEXT REFERENCES orgs(id) ON DELETE CASCADE,user TEXT NOT NULL,thread TEXT NOT NULL,agent TEXT NOT NULL,name TEXT NOT NULL,prompt TEXT NOT NULL,answer TEXT NOT NULL,mode TEXT NOT NULL,product TEXT,context TEXT NOT NULL,created INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS personal_history ON messages(org,user,created);
 CREATE TABLE IF NOT EXISTS results(id TEXT PRIMARY KEY,org TEXT REFERENCES orgs(id) ON DELETE CASCADE,user TEXT NOT NULL,title TEXT NOT NULL,body TEXT NOT NULL,name TEXT NOT NULL,created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS logs(id TEXT PRIMARY KEY,org TEXT REFERENCES orgs(id) ON DELETE CASCADE,user TEXT NOT NULL,action TEXT NOT NULL,detail TEXT NOT NULL,created INTEGER NOT NULL);
 CREATE TEMP TABLE IF NOT EXISTS approvals(org TEXT,user TEXT,token TEXT,fingerprint TEXT,expires INTEGER,PRIMARY KEY(org,user));
 CREATE TABLE IF NOT EXISTS usage(id TEXT PRIMARY KEY,org TEXT REFERENCES orgs(id) ON DELETE CASCADE,user TEXT NOT NULL,agent TEXT NOT NULL,mode TEXT NOT NULL,cost INTEGER NOT NULL,created INTEGER NOT NULL,status TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS leads(id TEXT PRIMARY KEY,org TEXT REFERENCES orgs(id) ON DELETE CASCADE,user TEXT NOT NULL,name TEXT NOT NULL,product TEXT NOT NULL,stage TEXT NOT NULL,notes TEXT NOT NULL,updated INTEGER NOT NULL,UNIQUE(org,name,product));
 CREATE TABLE IF NOT EXISTS routines(id TEXT PRIMARY KEY,org TEXT REFERENCES orgs(id) ON DELETE CASCADE,user TEXT NOT NULL,title TEXT NOT NULL,agent TEXT NOT NULL,prompt TEXT NOT NULL,days INTEGER NOT NULL,due INTEGER NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,last TEXT);
 CREATE INDEX IF NOT EXISTS due_routines ON routines(enabled,due);`)
  const one = (sql, ...args) => db.prepare(sql).get(...args)
  const all = (sql, ...args) => db.prepare(sql).all(...args)
  const run = (sql, ...args) => db.prepare(sql).run(...args)
  function atomic(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const value = fn()
      db.exec('COMMIT')
      return value
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  }
  return { one, all, run, atomic, close: () => db.close() }
}
export function log(db, who, action, detail) {
  db.run('INSERT INTO logs VALUES(?,?,?,?,?,?)', id(), who.org, who.user, action, detail, Date.now())
}
export function makeOrg(db, user, name, demo = false) {
  const org = id(),
    now = Date.now()
  db.run(
    'INSERT INTO orgs VALUES(?,?,?,?,?,?)',
    org,
    name,
    10000,
    10,
    JSON.stringify(['运营部', '内容部', '设计部']),
    +demo
  )
  db.run(
    "INSERT INTO members(org,user,role,department,quota) VALUES(?,?,'owner','运营部',3000)",
    org,
    user
  )
  log(db, { org, user }, '创建组织', name)
  if (demo) {
    const colleagues = []
    for (const [n, d, r] of [
      ['林沐', '内容部', 'admin'],
      ['陈悦', '运营部', 'member'],
      ['周锦', '设计部', 'member'],
    ]) {
      const u = id()
      colleagues.push(u)
      db.run('INSERT INTO users (id,name,demo) VALUES(?,?,1)', u, n)
      db.run('INSERT INTO members(org,user,role,department,quota) VALUES(?,?,?,?,?)', org, u, r, d, 1500)
    }
    for (const [kind, n, b, target] of [
      [
        'doc',
        'Luma 品牌用语规范',
        '品牌语气轻松、简洁，先写场景再写功能。\n请勿使用“全网第一”“绝对安全”等无依据的承诺。\n英文用短句，型号与容量以商品表为准。',
        null,
      ],
      [
        'doc',
        '香水分装瓶 · 商品资料',
        '5ml 便携香水分装瓶，支持重复灌装，瓶身有余量窗。场景为通勤和短途旅行。不要宣传防摔、防漏或航空认证。',
        null,
      ],
      [
        'skill',
        '上新前检查清单',
        '核对 {{商品}} 的容量、材质和包装。\n逐条标注卖点依据，删除无法核实的宣传语。\n检查标题、五点和图片上的数据是否一致。',
        'listing',
      ],
      [
        'agent',
        '新品试卖助理',
        '按贡献利润排序。只把销量不低于上期且贡献利润为正的商品列入试卖候选。为每款列出风险和下一步。',
        'scout',
      ],
    ])
      db.run(
        'INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?)',
        id(),
        org,
        user,
        kind,
        n,
        b,
        target,
        'team',
        '',
        now
      )
    for (const [index, n, prod, stage, note] of [
      [0, '@ivy.example', '5ml 香水分装瓶', '待联系', '先复核美妆内容'],
      [1, '@ada.example', '折叠旅行收纳包', '已回复', '示例记录，待确认档期'],
    ]) {
      db.run(
        'INSERT INTO leads VALUES(?,?,?,?,?,?,?,?)',
        id(),
        org,
        colleagues[index],
        n,
        prod,
        stage,
        note,
        now
      )
    }
    db.run(
      'INSERT INTO results VALUES(?,?,?,?,?,?,?)',
      id(),
      org,
      colleagues[0],
      '通勤场景 · 分装瓶试拍',
      '## 拍摄清单\n\n1. 俯拍通勤包和一整瓶香水，展示收纳问题。\n2. 切到 5ml 分装瓶，特写余量窗。\n3. 将分装瓶放进侧袋，定格产品名称。\n\n> 示例成果，拍摄前核对实物。',
      '内容组',
      now
    )
  }
  return org
}
export function current(db, token) {
  return db.one(
    `SELECT s.user,s.org,u.name,u.account,u.demo,m.role,m.department,m.quota,m.used,m.active
 FROM sessions s JOIN users u ON s.user=u.id JOIN members m ON m.org=s.org AND m.user=s.user
 WHERE s.token=? AND s.expires>? AND m.active=1`,
    token,
    Date.now()
  )
}
export const manager = (who) => who.role === 'owner' || who.role === 'admin'
export const requireAdmin = (who) => allowed(manager(who), '此操作需要管理员权限', 403)
export const requireOwner = (who) => allowed(who.role === 'owner', '此操作需要组织所有者权限', 403)
export function orgInfo(db, org) {
  const out = db.one('SELECT * FROM orgs WHERE id=?', org)
  out.departments = JSON.parse(out.departments)
  return out
}
export function budget(db, org) {
  return db.one(
    'SELECT sum(quota) AS assigned,sum(used) AS used,sum(active) AS seats FROM members WHERE org=?',
    org
  )
}
export function visible(db, who, includeDraft = false) {
  const list = db.all(
    'SELECT a.*,u.name AS authorName FROM assets a JOIN users u ON u.id=a.author WHERE a.org=? ORDER BY updated DESC',
    who.org
  )
  return list.filter((a) => {
    if (a.visibility === 'personal') return who.user === a.author
    if (a.visibility === 'draft') return includeDraft && (manager(who) || who.user === a.author)
    return manager(who) || !a.department || a.department === who.department
  })
}
export function dataset(db, org, type) {
  const row = db.one('SELECT * FROM datasets WHERE org=? AND type=?', org, type)
  const rows = row ? JSON.parse(row.body) : type === 'products' ? sampleRows : sampleCreators
  return {
    rows,
    example: !row,
    name: row?.name || (type === 'products' ? '示例商品' : '示例达人'),
    updated: row?.updated || null,
    version: digest(JSON.stringify([row?.updated || null, row?.name || null, rows])),
  }
}
export function snapshot(db, who, model) {
  if (!who) return null
  const { user, org } = who,
    admin = manager(who)
  const team = orgInfo(db, org)
  const spaces = db.all(
    'SELECT o.id,o.name,m.role FROM orgs o JOIN members m ON m.org=o.id WHERE m.user=? AND m.active=1',
    user
  )
  const members = admin
    ? db.all(
        'SELECT m.*,u.name FROM members m JOIN users u ON m.user=u.id WHERE org=? ORDER BY m.rowid',
        org
      )
    : []
  const assets = visible(db, who, true)
  const messages = db
    .all('SELECT * FROM messages WHERE org=? AND user=? ORDER BY created,rowid', org, user)
    .map((m) => ({ ...m, context: JSON.parse(m.context) }))
  const results = db.all(
    'SELECT r.*,u.name AS author FROM results r JOIN users u ON u.id=r.user WHERE org=? ORDER BY created DESC',
    org
  )
  const logs = admin
    ? db.all(
        'SELECT l.*,u.name FROM logs l JOIN users u ON u.id=l.user WHERE org=? ORDER BY created DESC LIMIT 500',
        org
      )
    : []
  const usage = db.all(
    'SELECT s.*,u.name FROM usage s JOIN users u ON u.id=s.user WHERE org=? AND (?=1 OR s.user=?) ORDER BY created DESC',
    org,
    +admin,
    user
  )
  const invites = admin ? db.all('SELECT * FROM invites WHERE org=? AND expires>?', org, Date.now()) : []
  const leads = db.all('SELECT * FROM leads WHERE org=? ORDER BY updated DESC', org)
  const routines = db.all('SELECT * FROM routines WHERE org=? AND user=? ORDER BY due', org, user)
  return {
    me: who,
    admin,
    demo: !!who.demo,
    team,
    spaces,
    assets,
    members,
    messages,
    results,
    usage,
    logs,
    invites,
    leads,
    routines,
    summary: budget(db, org),
    products: dataset(db, org, 'products'),
    creators: dataset(db, org, 'creators'),
    model: model || null,
  }
}
