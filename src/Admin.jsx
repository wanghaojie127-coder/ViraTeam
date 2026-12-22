import { useState } from 'react'
import { ChevronRight, Plus, UsersRound, UserPlus, Coins } from 'lucide-react'
import {
  useVira,
  number,
  ActionForm,
  Field,
  Modal,
  SearchBox,
  when,
  Tabs,
  CopyButton,
  CsvButton,
} from './common.jsx'
import { roles, kinds, sources, usageHelp } from '../shared/catalog.mjs'
import { Table, Stats } from './Tools.jsx'
import { Knowledge } from './Library.jsx'
const states = { done: '成功', pending: '运行中', failed: '失败 · 已返还' }
function Overview() {
  const { session: s, go } = useVira()
  const { team, summary } = s,
    live = s.assets.filter((a) => a.visibility === 'team')
  const values = Object.entries(kinds).map(([k, label]) => [
    label,
    live.filter((a) => a.kind === k).length,
  ])
  const complete = s.usage.filter((u) => u.status === 'done')
  return (
    <div className="page admin-view">
      <div className="toolbar">
        <h1>概览</h1>
        <div className="row wrap">
          <button className="btn primary" onClick={() => go('/admin/members')}>
            <UsersRound />
            管理成员
          </button>
          <button className="btn" onClick={() => go('/admin/budget')}>
            <Coins />
            分配积分
          </button>
        </div>
      </div>
      <section className="panel summary-panel">
        <div className="identity">
          <div className="tile">{team.name[0]}</div>
          <div>
            <div className="row">
              <h2>{team.name}</h2>
              <span className="tag green">{s.demo ? '体验空间' : '使用中'}</span>
            </div>
            <p className="muted">
              组织标识　{team.id.slice(0, 8)}　 ·　{team.departments.length} 个部门　 ·　{summary.seats}{' '}
              位成员
            </p>
          </div>
        </div>
        <div className="overview-cards">
          {[
            ['团队空间', s.demo ? '体验版' : '自建版', '本地服务', 'settings', '组织设置'],
            [
              '席位占用',
              summary.seats + ' / ' + team.seats,
              <progress max={team.seats} value={summary.seats} />,
              'members',
              '管理成员',
            ],
            [
              '可分配积分',
              number(team.budget - summary.assigned),
              '总额度 ' + number(team.budget) + ' 积分',
              'budget',
              '积分管理',
            ],
          ].map(([t, v, h, url, cta]) => (
            <button key={t} onClick={() => go('/admin/' + url)}>
              <span>
                {t}
                <small>
                  {cta}
                  <ChevronRight />
                </small>
              </span>
              <strong>{v}</strong>
              <div>{h}</div>
            </button>
          ))}
        </div>
      </section>
      <div className="two-panels">
        <section className="panel">
          <div className="panel-title">
            <h2>团队用量</h2>
            <button className="text-btn" onClick={() => go('/admin/usage')}>
              用量明细 <ChevronRight />
            </button>
          </div>
          <div className="metrics">
            {[
              ['已用积分', number(summary.used)],
              ['成功任务', complete.length],
              ['自定义模型调用成功', complete.filter((x) => x.mode === 'model').length],
              ['使用人数', new Set(complete.map((x) => x.user)).size],
            ].map(([k, v]) => (
              <div key={k}>
                {k}
                <strong>{v}</strong>
              </div>
            ))}
          </div>
          <p className="notes">{usageHelp}</p>
        </section>
        <section className="panel">
          <div className="panel-title">
            <h2>企业资产摘要</h2>
            <span className="muted">已共享</span>
          </div>
          <div className="metrics">
            {[...values, ['团队成果', s.results.length]].map(([k, v]) => (
              <button key={k} onClick={() => go(k === '团队成果' ? '/app/results' : '/admin/assets')}>
                {k}
                <b>
                  {v}
                  <ChevronRight />
                </b>
              </button>
            ))}
          </div>
          <p className="notes">团队草稿 {s.assets.filter((a) => a.visibility === 'draft').length} 份</p>
        </section>
      </div>
      <section className="panel">
        <div className="panel-title">
          <h2>最近操作</h2>
          <button className="text-btn" onClick={() => go('/admin/logs')}>
            全部日志 <ChevronRight />
          </button>
        </div>
        <div className="log-rows">
          {s.logs.slice(0, 5).map((l) => (
            <div key={l.id}>
              <span>{l.name}</span>
              <b>{l.action}</b>
              <p>{l.detail}</p>
              <time>{when(l.created)}</time>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
function Invitations({ close }) {
  const { session: s, act, say, go } = useVira()
  return (
    <Modal title="邀请成员" close={close}>
      {s.demo ? (
        <div className="form">
          <div className="notice">
            体验空间使用虚构成员。要邀请自己的同事，请先创建正式组织，其他同事需连接同一服务。
          </div>
          <button className="btn primary" onClick={() => go('/register')}>
            注册并创建组织
          </button>
        </div>
      ) : (
        <>
          <ActionForm
            submit={async (data) => {
              await act('invite', data)
              say('邀请码已创建')
            }}
            button="生成邀请码"
          >
            <Field
              label="加入部门"
              hint="每个邀请码有效期为 7 天，只能使用一次。加入后默认为成员，自动分配最多 200 积分。"
            >
              <select name="department">
                {s.team.departments.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </Field>
          </ActionForm>
          {s.invites.map((i) => (
            <div className="invite" key={i.id}>
              <div>
                <small>
                  {i.department} · {when(i.expires)} 过期
                </small>
                <p>{i.id}</p>
              </div>
              <CopyButton text={i.id} compact />
              <button
                className="text-btn danger"
                onClick={async () => {
                  try {
                    await act('revoke', { id: i.id })
                  } catch (e) {
                    say(e.message, true)
                  }
                }}
              >
                撤销
              </button>
            </div>
          ))}
        </>
      )}
    </Modal>
  )
}
function MemberModal({ member: m, close, credit }) {
  const { session: s, act, say, confirm } = useVira()
  const [quota, set] = useState(m.quota)
  const max = s.team.budget - s.summary.assigned + m.quota
  const save = async (data) => {
    const active = data.active ? data.active === 'yes' : !!m.active
    if (
      !active &&
      m.active &&
      !(await confirm(
        '停用此成员？',
        '将退出其当前组织会话、暂停定时任务，并收回未使用的积分。',
        '停用'
      ))
    )
      return
    await act('member', { ...data, user: m.user, active })
    close()
    say('成员资料已更新')
  }
  return (
    <Modal title={(credit ? '调整积分 · ' : '管理成员 · ') + m.name} close={close}>
      <ActionForm submit={save} cancel={close}>
        {!credit && (
          <>
            <Field label="所属部门">
              <select name="department" defaultValue={m.department}>
                {s.team.departments.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </Field>
            {m.role !== 'owner' && (
              <div className="fields">
                <Field label="角色">
                  <select name="role" disabled={s.me.role !== 'owner'} defaultValue={m.role}>
                    <option value="member">成员</option>
                    <option value="admin">管理员</option>
                  </select>
                </Field>
                <Field label="席位">
                  <select name="active" defaultValue={m.active ? 'yes' : 'no'}>
                    <option value="yes">启用</option>
                    <option value="no">停用</option>
                  </select>
                </Field>
              </div>
            )}
          </>
        )}
        <Field
          label="分配积分总额"
          hint={'已使用 ' + number(m.used) + ' 积分，可设置上限为 ' + number(max) + '。'}
        >
          <input
            type="number"
            name="quota"
            value={quota}
            onChange={(e) => set(e.target.value)}
            min={m.used}
            max={max}
            step={1}
            required
          />
        </Field>
        <input
          aria-label="调整分配额度"
          type="range"
          min={m.used}
          max={max}
          step={1}
          value={quota}
          onChange={(e) => set(e.target.value)}
        />
        <p className="notice">
          调整后个人剩余 {number(quota - m.used)} 积分，组织还可分配 {number(max - quota)} 积分。
        </p>
      </ActionForm>
    </Modal>
  )
}
function Members({ credit = false }) {
  const { session: s, act, say } = useVira()
  const [search, find] = useState(''),
    [dept, select] = useState('全部'),
    [modal, set] = useState(null)
  const rows = s.members.filter(
    (m) =>
      (dept === '全部' || dept === m.department) && m.name.toLowerCase().includes(search.toLowerCase())
  )
  const headers = ['成员', '所属部门', '角色', '席位', '分配积分', '已用', '剩余', '操作']
  const { budget } = s.team,
    { used, assigned } = s.summary
  const close = () => set(null)
  return (
    <div className="page admin-view">
      <div className="toolbar">
        <div>
          <h1>{credit ? '积分管理' : '成员与部门'}</h1>
          <p className="sub">
            {credit
              ? usageHelp
              : '已用 ' +
                s.summary.seats +
                ' / ' +
                s.team.seats +
                ' 个席位，团队有 ' +
                s.team.departments.length +
                ' 个部门。'}
          </p>
        </div>
        {!credit ? (
          <div className="row wrap">
            <button className="btn" onClick={() => set('dept')}>
              <Plus />
              新建部门
            </button>
            <button className="btn primary" onClick={() => set('invite')}>
              <UserPlus />
              邀请成员
            </button>
          </div>
        ) : (
          <CsvButton
            rows={[
              headers.slice(0, -1),
              ...rows.map((m) => [
                m.name,
                m.department,
                roles[m.role],
                m.active ? '启用' : '停用',
                m.quota,
                m.used,
                m.quota - m.used,
              ]),
            ]}
            name="成员积分"
          />
        )}
      </div>
      {credit && (
        <Stats
          items={[
            ['总额', number(budget)],
            ['可分配', number(budget - assigned)],
            ['已分配', number(assigned)],
            ['已使用', number(used)],
          ]}
        />
      )}
      <div className="toolbar">
        <Tabs choices={['全部', ...s.team.departments]} value={dept} set={select} />
        <SearchBox value={search} set={find} placeholder="搜索成员姓名" />
      </div>
      <Table
        headers={headers}
        rows={rows.map((m) => [
          <b>
            {m.name}
            {m.user === s.me.user ? '（我）' : ''}
          </b>,
          m.department,
          roles[m.role],
          <span className={'tag ' + (m.active ? 'green' : '')}>{m.active ? '已启用' : '已停用'}</span>,
          number(m.quota),
          number(m.used),
          number(m.quota - m.used),
          (s.me.role === 'owner' || m.role === 'member') && (m.active || !credit) ? (
            <button className="text-btn" onClick={() => set(m)}>
              {credit ? '调整积分' : '编辑'}
            </button>
          ) : (
            '—'
          ),
        ])}
      />
      {modal === 'invite' && <Invitations close={close} />}
      {modal === 'dept' && (
        <Modal close={close} title="新建部门">
          <ActionForm
            submit={async (data) => {
              await act('department', data)
              close()
              say('部门已创建')
            }}
            cancel={close}
          >
            <Field label="部门名称">
              <input name="name" maxLength={24} required />
            </Field>
          </ActionForm>
        </Modal>
      )}
      {modal?.user && <MemberModal member={modal} credit={credit} close={close} />}
    </div>
  )
}
function Records({ usage = false }) {
  const { session: s } = useVira()
  const [search, find] = useState(''),
    [member, select] = useState(''),
    [days, set] = useState('all')
  const rows = (usage ? s.usage : s.logs).filter(
    (x) =>
      (!member || member === x.user) &&
      (days === 'all' || x.created > Date.now() - Number(days) * 86400000) &&
      [x.name, x.agent, x.detail, x.action].join(' ').toLowerCase().includes(search.toLowerCase())
  )
  const title = usage ? '用量明细' : '操作日志'
  const headers = usage
    ? ['时间', '成员', '助理', '模式', '状态', '积分']
    : ['时间', '成员', '操作', '对象']
  const values = rows.map((x) => [
    new Date(x.created).toLocaleString('zh-CN', { hour12: false }),
    x.name,
    ...(usage ? [x.agent, sources[x.mode], states[x.status], x.cost] : [x.action, x.detail]),
  ])
  return (
    <div className="page admin-view">
      <div className="toolbar">
        <div>
          <h1>{title}</h1>
          <p className="sub">
            {usage
              ? '共 ' + rows.length + ' 次任务，使用 ' + rows.reduce((n, r) => n + r.cost, 0) + ' 积分。'
              : '展示最近 500 条团队管理记录。'}
          </p>
        </div>
        <CsvButton name={title} rows={[headers, ...values]} />
      </div>
      <div className="toolbar">
        <Tabs
          choices={['all', '1', '7', '30'].map((d) => [d, d === 'all' ? '全部时间' : '近 ' + d + ' 天'])}
          value={days}
          set={set}
        />
        <div className="row wrap">
          <select aria-label="成员筛选" value={member} onChange={(e) => select(e.target.value)}>
            <option value="">全部成员</option>
            {s.members.map((m) => (
              <option key={m.user} value={m.user}>
                {m.name}
              </option>
            ))}
          </select>
          <SearchBox value={search} set={find} placeholder={'搜索' + title} />
        </div>
      </div>
      <Table headers={headers} rows={values} />
    </div>
  )
}
function Settings() {
  const { session: s, act, say } = useVira()
  const { team: t } = s,
    locked = s.me.role !== 'owner'
  return (
    <div className="page admin-view">
      <div className="toolbar">
        <h1>组织设置</h1>
      </div>
      <div className="two-panels">
        <section className="panel">
          <div className="panel-title">
            <h2>基本信息</h2>
            <span className="tag">{roles[s.me.role]}</span>
          </div>
          <div className="panel-content">
            <ActionForm
              submit={async (data) => {
                await act('settings', data)
                say('组织已更新')
              }}
              button={locked ? '仅所有者可调整' : '保存设置'}
              disabled={locked}
            >
              <Field label="组织名称">
                <input required maxLength={48} name="name" defaultValue={t.name} disabled={locked} />
              </Field>
              <Field label="席位数量">
                <input
                  type="number"
                  name="seats"
                  min={s.summary.seats}
                  max={1000}
                  defaultValue={t.seats}
                  disabled={locked}
                  required
                />
              </Field>
              <Field
                label="内部积分总额"
                hint={'最低 ' + s.summary.assigned + ' 分。仅为内部配额，调整不会产生订单或付费。'}
              >
                <input
                  name="budget"
                  type="number"
                  min={s.summary.assigned}
                  max={10000000}
                  defaultValue={t.budget}
                  disabled={locked}
                  required
                />
              </Field>
            </ActionForm>
          </div>
        </section>
        <section className="panel">
          <div className="panel-title">
            <h2>自定义模型</h2>
            <span className="tag">{s.model ? '已配置' : '本地模式'}</span>
          </div>
          <div className="panel-content">
            <h3>组织标识</h3>
            <div className="row wrap">
              <code>{t.id}</code>
              <CopyButton text={t.id} compact />
            </div>
            {s.demo ? (
              <p className="notice">
                体验团队无法调用外部模型。注册自己的组织后，可由部署者在服务端配置。
              </p>
            ) : s.model ? (
              <p className="notice">
                {s.model.id} · {s.model.url}
                <br />
                {s.model.pricing}
              </p>
            ) : (
              <p className="notice">
                由部署者在 .env 中配置 VIRA_MODEL_URL、VIRA_MODEL_ID、VIRA_MODEL_KEY 和
                VIRA_MODEL_PRICE，把本页组织标识加入 VIRA_MODEL_ORGS 并重启服务。
              </p>
            )}
            <p className="sub">
              密钥只保存在服务端。每次发送会先显示完整请求，用户确认后才会连接模型服务。建议先用团队测试数据核对生成结果。
            </p>
          </div>
        </section>
      </div>
    </div>
  )
}
export function Admin() {
  const { path } = useVira()
  switch (path) {
    case '/admin/members':
      return <Members />
    case '/admin/budget':
      return <Members credit />
    case '/admin/usage':
      return <Records usage />
    case '/admin/logs':
      return <Records />
    case '/admin/assets':
      return <Knowledge admin />
    case '/admin/settings':
      return <Settings />
    default:
      return <Overview />
  }
}
