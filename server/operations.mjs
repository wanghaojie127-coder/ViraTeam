import { randomBytes } from 'node:crypto'
import { agents, kinds } from '../shared/catalog.mjs'
import { validateRows } from '../shared/commerce.mjs'
import {
  allowed,
  integer,
  str,
  id,
  log,
  orgInfo,
  budget,
  requireAdmin,
  requireOwner,
  manager,
  dataset,
  makeOrg,
} from './db.mjs'
export function join(db, user, code) {
  const invite = db.one('SELECT * FROM invites WHERE id=? AND expires>?', code.toUpperCase(), Date.now())
  allowed(invite, '邀请码不存在、已过期或已使用')
  const org = invite.org,
    team = orgInfo(db, org),
    summary = budget(db, org)
  allowed(
    !db.one('SELECT 1 FROM members WHERE user=? AND org=?', user, org),
    '已加入或曾加入过该团队，请联系管理员'
  )
  allowed(summary.seats < team.seats, '团队席位不足，请联系管理员')
  db.run(
    "INSERT INTO members(org,user,role,department,quota) VALUES(?,?,'member',?,?)",
    org,
    user,
    invite.department,
    Math.min(200, team.budget - summary.assigned)
  )
  db.run('DELETE FROM invites WHERE id=?', invite.id)
  log(db, { user, org }, '加入组织', invite.department)
  return org
}
function changeOrg(db, who, data, token) {
  allowed(!who.demo, '请先注册正式账号')
  let org
  if (data.create) {
    const name = str(data.create, 48, '组织名')
    allowed(!/^VT-/i.test(name), '组织名不能以 VT- 开头')
    org = makeOrg(db, who.user, name)
  } else if (data.code) org = join(db, who.user, str(data.code, 50, '邀请码'))
  else {
    org = str(data.id)
    allowed(
      db.one('SELECT 1 FROM members WHERE user=? AND org=? AND active=1', who.user, org),
      '无权进入该组织',
      403
    )
  }
  db.run('UPDATE sessions SET org=? WHERE token=?', org, token)
}
function updateMember(db, who, data) {
  requireAdmin(who)
  const { org } = who,
    team = orgInfo(db, org),
    summary = budget(db, org)
  const user = str(data.user),
    member = db.one(
      'SELECT m.*,u.name FROM members m JOIN users u ON u.id=m.user WHERE org=? AND user=?',
      org,
      user
    )
  allowed(member, '没有找到该成员', 404)
  const role = data.role ?? member.role,
    department = data.department ?? member.department
  const active = data.active === undefined ? member.active : +!!data.active
  if (who.role !== 'owner')
    allowed(member.role === 'member' && role === 'member', '只能由所有者管理其他管理员或授予权限', 403)
  allowed(
    member.role === 'owner' ? role === 'owner' && active : ['admin', 'member'].includes(role),
    '不能修改所有者身份或停用所有者'
  )
  allowed(team.departments.includes(department), '请选择已有部门')
  allowed(!active || member.active || summary.seats < team.seats, '已无可用席位')
  const quota = active ? integer(data.quota ?? member.quota) : member.used
  allowed(quota >= member.used, '额度不能低于已用积分')
  allowed(summary.assigned - member.quota + quota <= team.budget, '超过组织可分配积分')
  db.run(
    'UPDATE members SET quota=?,department=?,active=?,role=? WHERE org=? AND user=?',
    quota,
    department,
    active,
    role,
    org,
    user
  )
  if (!active) {
    db.run('DELETE FROM sessions WHERE org=? AND user=?', org, user)
    db.run('UPDATE routines SET enabled=0 WHERE org=? AND user=?', org, user)
  }
  log(
    db,
    who,
    active ? '调整成员' : '停用成员',
    member.name + ' · ' + department + ' · ' + role + ' · ' + quota + ' 积分'
  )
}
function saveAsset(db, who, data, remove = false) {
  const { org, user } = who
  const prev = data.id ? db.one('SELECT * FROM assets WHERE id=? AND org=?', str(data.id), org) : null
  if (data.id || remove) allowed(prev, '该资料不存在', 404)
  if (prev) {
    allowed(
      prev.author === user || (manager(who) && prev.visibility !== 'personal'),
      '无权修改此项',
      403
    )
    if (prev.visibility === 'team') requireAdmin(who)
    if (data.updated !== undefined)
      allowed(prev.updated === data.updated, '内容已被其他人修改，请刷新后重试', 409)
  }
  if (remove) {
    db.run('DELETE FROM assets WHERE org=? AND id=?', org, prev.id)
    log(db, who, '删除' + kinds[prev.kind], prev.visibility === 'personal' ? '个人资料' : prev.name)
    return
  }
  const kind = prev?.kind ?? data.kind,
    visibility = data.visibility ?? 'personal'
  allowed(
    Object.hasOwn(kinds, kind) && ['team', 'personal', 'draft'].includes(visibility),
    '类型或范围无效'
  )
  if (visibility === 'team') requireAdmin(who)
  if (prev && prev.author !== user)
    allowed(visibility !== 'personal', '无法将他人的资料转成个人资料', 403)
  const department = visibility === 'team' && data.department ? str(data.department, 24, '部门') : ''
  allowed(!department || orgInfo(db, org).departments.includes(department), '无效部门')
  const name = str(data.name, 55),
    body = str(data.body, 25000, '内容')
  const target = kind === 'doc' ? null : str(data.target, 20, '基础能力')
  if (target)
    allowed(
      agents.some((a) => a.id === target),
      '请选择内置基础能力'
    )
  const key = prev?.id ?? id()
  db.run(
    `INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,body=excluded.body,target=excluded.target,visibility=excluded.visibility,department=excluded.department,updated=excluded.updated`,
    key,
    org,
    prev?.author ?? user,
    kind,
    name,
    body,
    target,
    visibility,
    department,
    Date.now()
  )
  log(
    db,
    who,
    (visibility === 'team' ? '共享' : prev?.visibility === 'team' ? '下架' : '保存') + kinds[kind],
    visibility === 'personal' ? '个人资料' : name
  )
  return { id: key }
}
export function operate(db, who, action, data, token) {
  const { org, user } = who,
    team = orgInfo(db, org)
  switch (action) {
    case 'organization':
      return changeOrg(db, who, data, token)
    case 'settings': {
      requireOwner(who)
      const name = str(data.name, 48, '组织名'),
        limit = integer(data.budget),
        seats = integer(data.seats, 1000)
      const summary = budget(db, org)
      allowed(limit >= summary.assigned && seats >= summary.seats, '总额或席位不能小于已分配的数量')
      db.run('UPDATE orgs SET name=?,budget=?,seats=? WHERE id=?', name, limit, seats, org)
      log(db, who, '更新组织', name + ' · ' + seats + ' 席 · ' + limit + ' 积分')
      return
    }
    case 'department': {
      requireAdmin(who)
      const name = str(data.name, 24, '部门名')
      allowed(name !== '全部' && !team.departments.includes(name), '部门名已存在或被保留')
      team.departments.push(name)
      db.run('UPDATE orgs SET departments=? WHERE id=?', JSON.stringify(team.departments), org)
      log(db, who, '新建部门', name)
      return
    }
    case 'invite': {
      requireAdmin(who)
      allowed(!who.demo, '体验空间不开放邀请。请注册账号后创建正式组织。')
      const department = str(data.department, 24, '部门')
      allowed(team.departments.includes(department), '无效部门')
      allowed(budget(db, org).seats < team.seats, '没有空闲席位，请先调整组织设置')
      const key = 'VT-' + randomBytes(12).toString('hex').toUpperCase()
      db.run('INSERT INTO invites VALUES(?,?,?,?)', key, org, department, Date.now() + 7 * 86400000)
      log(db, who, '创建邀请码', department)
      return { code: key }
    }
    case 'revoke': {
      requireAdmin(who)
      allowed(
        db.run('DELETE FROM invites WHERE org=? AND id=?', org, str(data.id)).changes,
        '邀请码不存在',
        404
      )
      log(db, who, '撤销邀请码', '未使用的邀请码')
      return
    }
    case 'member':
      return updateMember(db, who, data)
    case 'asset':
      return saveAsset(db, who, data)
    case 'delete-asset':
      return saveAsset(db, who, data, true)
    case 'dataset': {
      requireAdmin(who)
      const type = data.type
      allowed(['products', 'creators'].includes(type), '数据类型不支持')
      allowed(data.version === dataset(db, org, type).version, '数据已经更新，请刷新后重新导入', 409)
      if (data.reset) {
        db.run('DELETE FROM datasets WHERE org=? AND type=?', org, type)
        log(db, who, '使用示例数据', type)
        return
      }
      const name = str(data.name, 110, '文件名')
      let rows
      try {
        rows = validateRows(data.rows, type)
      } catch (err) {
        allowed(false, err.message)
      }
      db.run(
        'INSERT OR REPLACE INTO datasets VALUES(?,?,?,?,?)',
        org,
        type,
        name,
        JSON.stringify(rows),
        Date.now()
      )
      log(db, who, '更新数据', name + ' · ' + rows.length + ' 条')
      return
    }
    case 'lead': {
      const name = str(data.name, 100, '达人名'),
        product = str(data.product, 100, '商品名'),
        stage = str(data.stage, 15),
        notes = str(data.notes || '', 2000, '备注', true)
      allowed(['待联系', '已邀约', '已回复', '合作中', '已结束'].includes(stage), '无效进度')
      const key = data.id ? str(data.id) : id()
      if (data.id)
        allowed(db.one('SELECT 1 FROM leads WHERE org=? AND id=?', org, key), '记录不存在', 404)
      allowed(
        !db.one(
          'SELECT 1 FROM leads WHERE org=? AND name=? AND product=? AND id<>?',
          org,
          name,
          product,
          key
        ),
        '此达人和商品已有合作记录'
      )
      db.run(
        'INSERT INTO leads VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,product=excluded.product,stage=excluded.stage,notes=excluded.notes,updated=excluded.updated',
        key,
        org,
        user,
        name,
        product,
        stage,
        notes,
        Date.now()
      )
      log(db, who, '更新合作进度', name + ' · ' + stage)
      return
    }
    case 'delete-lead': {
      const key = str(data.id)
      allowed(
        db.run(
          'DELETE FROM leads WHERE org=? AND id=? AND (user=? OR ?=1)',
          org,
          key,
          user,
          +manager(who)
        ).changes,
        '没有权限或记录已删除',
        403
      )
      log(db, who, '删除合作记录', key)
      return
    }
    case 'edit': {
      allowed(
        db.run(
          'UPDATE messages SET answer=? WHERE id=? AND user=? AND org=?',
          str(data.body, 50000, '结果'),
          str(data.id),
          user,
          org
        ).changes,
        '对话不存在',
        404
      )
      return
    }
    case 'delete-thread': {
      allowed(
        db.run('DELETE FROM messages WHERE org=? AND user=? AND thread=?', org, user, str(data.id))
          .changes,
        '没有找到此对话',
        404
      )
      return
    }
    case 'share': {
      const message = db.one(
        'SELECT * FROM messages WHERE org=? AND user=? AND id=?',
        org,
        user,
        str(data.id)
      )
      allowed(message, '无法分享该结果', 403)
      const title = str(data.title, 80, '标题'),
        body = str(data.body, 50000, '内容')
      db.run(
        'INSERT INTO results VALUES(?,?,?,?,?,?,?)',
        id(),
        org,
        user,
        title,
        body,
        message.name,
        Date.now()
      )
      log(db, who, '分享团队成果', title)
      return
    }
    case 'withdraw': {
      allowed(
        db.run(
          'DELETE FROM results WHERE org=? AND id=? AND (user=? OR ?=1)',
          org,
          str(data.id),
          user,
          +manager(who)
        ).changes,
        '无法撤回该成果',
        403
      )
      log(db, who, '撤回团队成果', str(data.id))
      return
    }
    case 'routine': {
      const title = str(data.title, 80),
        agent = str(data.agent),
        prompt = str(data.prompt, 3000, '任务说明'),
        days = integer(data.days, 30)
      allowed(agents.some((a) => a.id === agent) && [1, 7, 30].includes(days), '不支持的助理或重复周期')
      allowed(
        Number.isSafeInteger(data.due) &&
          data.due > Date.now() &&
          data.due < Date.now() + 366 * 86400000,
        '首次运行需在未来一年内'
      )
      db.run(
        'INSERT INTO routines(id,org,user,title,agent,prompt,days,due) VALUES(?,?,?,?,?,?,?,?)',
        id(),
        org,
        user,
        title,
        agent,
        prompt,
        days,
        data.due
      )
      log(db, who, '添加本地定时任务', '每 ' + days + ' 天')
      return
    }
    case 'toggle-routine':
    case 'delete-routine': {
      const key = str(data.id)
      const result =
        action === 'toggle-routine'
          ? db.run(
              'UPDATE routines SET enabled=1-enabled WHERE org=? AND user=? AND id=?',
              org,
              user,
              key
            )
          : db.run('DELETE FROM routines WHERE org=? AND user=? AND id=?', org, user, key)
      allowed(result.changes, '任务不存在', 404)
      return
    }
    default:
      allowed(false, '未知操作', 404)
  }
}
