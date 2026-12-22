import React, { useState, useEffect, useRef, Suspense } from 'react'
import {
  PanelLeft,
  ChevronDown,
  Search,
  SquarePen,
  ContactRound,
  Blocks,
  ChartColumn,
  BookOpen,
  GalleryVerticalEnd,
  Clock3,
  UsersRound,
  Building2,
  Settings2,
  LogOut,
  ArrowUpRight,
  MessageCircle,
  Menu,
  FileClock,
  Coins,
  LayoutGrid,
  BriefcaseBusiness,
  ArrowLeft,
  Plus,
  Trash2,
  RefreshCw,
  X,
} from 'lucide-react'
import { Brand, Avatar, useVira, SearchBox, Modal, number, ActionForm, Field, Spin } from './common.jsx'
import { agents, roles } from '../shared/catalog.mjs'
import { Market, Knowledge } from './Library.jsx'
import { DataHub, Creators, Results, Routines } from './Tools.jsx'
import { Admin } from './Admin.jsx'
import './workspace.css'
import Chat from './Chat.jsx'
const nav = [
  ['/app/chat', '新建对话', SquarePen],
  ['/app/agents', '跨境助理', ContactRound],
  ['/app/skills', '跨境技能市场', Blocks],
  ['/app/data', '数据连接', ChartColumn],
  ['/app/knowledge', '跨境知识库', BookOpen],
  ['/app/results', '团队成果', GalleryVerticalEnd],
  ['/app/creators', '达人合作', UsersRound],
  ['/app/routines', '定时任务', Clock3],
]
const adminNav = [
  ['/admin', '概览', LayoutGrid],
  ['/admin/members', '成员与部门', UsersRound],
  ['/admin/budget', '积分管理', Coins],
  ['/admin/usage', '用量明细', ChartColumn],
  ['/admin/assets', '企业资产', BriefcaseBusiness],
  ['/admin/logs', '操作日志', FileClock],
  ['/admin/settings', '组织设置', Settings2],
]
export function Account({ close }) {
  const { session: s, act, say, go } = useVira()
  const [mode, setMode] = useState('')
  const move = async (data) => {
    await act('organization', data)
    close()
    go('/app/agents')
    say('已切换组织')
  }
  return (
    <Modal title="账号与组织" close={close}>
      <div className="person">
        <span className="monogram">{s.me.name[0]}</span>
        <div>
          <b>{s.me.name}</b>
          <p>
            {s.me.account || '体验账号'} · {roles[s.me.role]}
          </p>
        </div>
        <span className="tag">{number(s.me.quota - s.me.used)} 积分可用</span>
      </div>
      <h3 className="spaced">我的组织</h3>
      <div className="org-list">
        {s.spaces.map((x) => (
          <button
            className="bar"
            key={x.id}
            disabled={x.id === s.me.org}
            onClick={() => move({ id: x.id }).catch((e) => say(e.message, true))}
          >
            <Building2 />
            {x.name}
            <span>{x.id === s.me.org ? '使用中' : '切换'}</span>
          </button>
        ))}
      </div>
      {s.demo ? (
        <>
          <div className="notice">
            这是一个独立体验空间，使用虚构数据。退出或超过 24 小时后无法找回，请先下载需要的成果。
          </div>
          <div className="actions">
            <button className="btn" onClick={() => go('/login')}>
              登录
            </button>
            <button className="btn primary" onClick={() => go('/register')}>
              注册正式账号
            </button>
          </div>
        </>
      ) : mode ? (
        <ActionForm
          submit={move}
          cancel={() => setMode('')}
          button={mode === 'code' ? '加入团队' : '创建团队'}
        >
          <Field label={mode === 'code' ? '一次性邀请码' : '组织名称'}>
            <input autoFocus name={mode} maxLength={48} required />
          </Field>
        </ActionForm>
      ) : (
        <div className="actions">
          <button className="btn" onClick={() => setMode('code')}>
            加入团队
          </button>
          <button className="btn primary" onClick={() => setMode('create')}>
            创建组织
          </button>
        </div>
      )}
    </Modal>
  )
}
function History({ open, query, search }) {
  const { session: s, go, act, confirm, say } = useVira()
  const [filter, set] = useState('')
  const threads = new Map()
  for (const msg of s.messages) {
    if (!threads.has(msg.thread)) threads.set(msg.thread, { ...msg, text: '' })
    const t = threads.get(msg.thread)
    t.text += ' ' + msg.prompt + ' ' + msg.answer
    t.created = msg.created
  }
  const rows = Array.from(threads.values())
    .sort((a, b) => b.created - a.created)
    .filter((m) => !search || m.text.toLowerCase().includes(filter.toLowerCase()))
  async function remove(m) {
    if (!(await confirm('删除这段对话？', '所有消息都会删除，已分享的成果副本仍会保留。', '删除')))
      return
    try {
      await act('delete-thread', { id: m.thread })
      if (m.thread === query.get('thread')) go('/app/chat')
      say('对话已删除')
    } catch (e) {
      say(e.message, true)
    }
  }
  return (
    <>
      {search && <SearchBox value={filter} set={set} placeholder="搜索消息内容" />}
      <div className="history-list">
        {rows.length ? (
          rows.map((m) => (
            <div
              className={'h-row ' + (query.get('thread') === m.thread ? 'active' : '')}
              key={m.thread}
            >
              <button onClick={() => open('/app/chat?thread=' + m.thread)} title={m.prompt}>
                <Avatar index={agents.find((a) => a.id === m.agent)?.avatar} size={20} />
                <span>{m.prompt}</span>
              </button>
              <button className="delete icon" onClick={() => remove(m)} aria-label="删除对话">
                <Trash2 />
              </button>
            </div>
          ))
        ) : (
          <p className="muted">{filter ? '没找到相关对话' : '新对话会保存在这里'}</p>
        )}
      </div>
    </>
  )
}
export default function Workspace() {
  const { session: s, path, query, go, act, say, confirm, refresh } = useVira()
  const [fold, toggle] = useState(false),
    [mobile, drawer] = useState(false),
    [search, find] = useState(false),
    [me, account] = useState(path === '/app/account')
  const [recents, show] = useState(true)
  const root = useRef(null)
  const admin = path.startsWith('/admin') && s.admin
  const list = admin ? adminNav : nav
  const selected = list.find(([url]) => url === path)
  const open = (url) => {
    drawer(false)
    find(false)
    if (url === '/app/chat' && path === url) {
      go(url + '?new=' + Date.now())
    } else go(url)
  }
  useEffect(() => {
    root.current?.scrollTo(0, 0)
    drawer(false)
  }, [path])
  useEffect(() => {
    const key = (e) => {
      if (e.key === 'Escape') drawer(false)
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault()
        find(true)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  async function logout() {
    if (
      s.demo &&
      !(await confirm('离开体验空间？', '退出后无法再打开这份体验数据，请先下载需要的成果。', '退出'))
    )
      return
    try {
      await act('logout')
      go('/enterprise')
    } catch (e) {
      say(e.message, true)
    }
  }
  const close = () => {
    account(false)
    if (path === '/app/account') go('/app/agents')
  }
  const view =
    path === '/app/chat' ? (
      <Suspense
        fallback={
          <div className="loader">
            <Spin />
          </div>
        }
      >
        <Chat key={query.toString() || 'new'} />
      </Suspense>
    ) : admin ? (
      <Admin />
    ) : path === '/app/knowledge' ? (
      <Knowledge />
    ) : path === '/app/data' ? (
      <DataHub />
    ) : path === '/app/creators' ? (
      <Creators />
    ) : path === '/app/results' ? (
      <Results />
    ) : path === '/app/routines' ? (
      <Routines />
    ) : (
      <Market key={path} type={path === '/app/skills' ? 'skill' : 'agent'} />
    )
  return (
    <div
      className={
        'workspace ' + (fold ? 'folded ' : '') + (admin ? 'is-admin ' : '') + (mobile ? 'drawer' : '')
      }
    >
      {mobile && <button className="scrim" onClick={() => drawer(false)} aria-label="收起侧栏" />}
      <aside className="sidebar">
        <div className="side-top">
          {admin ? (
            <button className="admin-brand" onClick={() => open('/admin')}>
              <Avatar size={30} />
              组织管理后台
            </button>
          ) : (
            <Brand small />
          )}
          <button className="icon desktop-only" aria-label="收起侧栏" onClick={() => toggle(true)}>
            <PanelLeft />
          </button>
          <button className="icon mobile-only" aria-label="关闭菜单" onClick={() => drawer(false)}>
            <X />
          </button>
        </div>
        <div className="side-scroll">
          <nav aria-label={admin ? '管理菜单' : '工作区菜单'}>
            {list.map(([url, label, Icon], i) => (
              <React.Fragment key={url}>
                {admin && { 1: '组织与成员', 2: '积分与用量', 4: '共享管理', 5: '设置' }[i] && (
                  <div className="nav-section">
                    {{ 1: '组织与成员', 2: '积分与用量', 4: '共享管理', 5: '设置' }[i]}
                  </div>
                )}
                <button onClick={() => open(url)} className={selected?.[0] === url ? 'active' : ''}>
                  <Icon />
                  {label}
                </button>
              </React.Fragment>
            ))}
            {admin ? (
              <button className="side-switch" onClick={() => open('/app/agents')}>
                <ArrowLeft />
                返回工作台
              </button>
            ) : (
              s.admin && (
                <button className="side-switch" onClick={() => open('/admin')}>
                  <Building2 />
                  企业控制台
                  <ArrowUpRight className="end" />
                </button>
              )
            )}
          </nav>
          {!admin && (
            <div className="recents">
              <div className="recents-head">
                <button onClick={() => show(!recents)} aria-expanded={recents}>
                  <MessageCircle />
                  最近对话
                  <ChevronDown />
                </button>
                <button className="icon" onClick={() => find(true)} aria-label="搜索历史对话">
                  <Search />
                </button>
                <button className="icon" onClick={() => open('/app/chat')} aria-label="新对话">
                  <Plus />
                </button>
              </div>
              {recents && <History open={open} query={query} />}
            </div>
          )}
        </div>
        <div className="who">
          <button className="who-open" onClick={() => account(true)}>
            <span className="monogram">{s.me.name[0]}</span>
            <span>
              <b>
                {s.me.name} <small>{roles[s.me.role]}</small>
              </b>
              <span>{s.team.name}</span>
            </span>
          </button>
          <button className="icon" aria-label="退出登录" title="退出登录" onClick={logout}>
            <LogOut />
          </button>
        </div>
      </aside>
      <div className="work-main">
        <div className="workbar">
          <button className="icon mobile-only" aria-label="打开菜单" onClick={() => drawer(true)}>
            <Menu />
          </button>
          {fold && (
            <button className="icon desktop-only" aria-label="展开侧栏" onClick={() => toggle(false)}>
              <PanelLeft />
            </button>
          )}
          <div className="breadcrumb">
            {admin && <span>企业管理　/　</span>}
            {path === '/app/chat' && query.has('thread') ? '任务对话' : selected?.[1] || '跨境助理'}
          </div>
          <div className="worktools">
            {s.demo && (
              <button className="demo-dot" onClick={() => account(true)}>
                体验空间
              </button>
            )}
            <button
              className="icon"
              onClick={async () => {
                if (await refresh()) say('已重新加载工作区')
              }}
              aria-label="刷新工作区"
              title="刷新工作区"
            >
              <RefreshCw />
            </button>
            <button className="points" onClick={() => account(true)} title="当前可用积分">
              <Coins />
              {number(s.me.quota - s.me.used)}
              <span> 积分</span>
            </button>
            <button className="icon" onClick={() => account(true)} aria-label="切换组织">
              <Settings2 />
            </button>
          </div>
        </div>
        <main ref={root} className={'work-body ' + (path === '/app/chat' ? 'conversation' : '')}>
          {view}
        </main>
      </div>
      {me && <Account close={close} />}
      {search && (
        <Modal title="搜索对话" close={() => find(false)}>
          <History search query={query} open={open} />
        </Modal>
      )}
    </div>
  )
}
