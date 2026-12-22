import { useState, useRef } from 'react'
import {
  Plus,
  BookOpen,
  PencilLine,
  Sparkles,
  FileUp,
  Trash2,
  Library,
  ArrowRight,
  FileText,
  Layers3,
  UserRoundCog,
} from 'lucide-react'
import { agents, kinds, skills } from '../shared/catalog.mjs'
import {
  Avatar,
  ActionForm,
  Field,
  Modal,
  SearchBox,
  Tabs,
  useVira,
  Empty,
  when,
  CopyButton,
  ErrorText,
} from './common.jsx'
export const statuses = { personal: '仅自己', draft: '团队草稿', team: '团队共享' }
export const available = (assets, k) => assets.filter((a) => a.kind === k && a.visibility !== 'draft')
export const availableAgents = (s) =>
  [...agents, ...available(s.assets, 'agent')].map((a) => ({
    ...a,
    category: a.category || '自定义助理',
    description: a.description || a.body,
    example: a.example || agents.find((i) => i.id === a.target)?.example,
  }))
export const availableSkills = (s) =>
  [...skills, ...available(s.assets, 'skill')].map((a) => ({
    ...a,
    category: a.category || '自定义技能',
    description: a.description || a.body,
  }))
const launch = (item) => '/app/chat?' + item.kind + '=' + encodeURIComponent(item.id)
export function AssetEditor({ item, close, onSaved }) {
  const { session: s, act, say, confirm } = useVira()
  const [body, write] = useState(item.body || ''),
    [name, rename] = useState(item.name || ''),
    [visibility, set] = useState(item.visibility || 'personal'),
    [target, base] = useState(item.target || 'scout')
  const picker = useRef(null)
  const [fileError, fileFail] = useState('')
  async function upload(e) {
    const f = e.target.files?.[0]
    if (!f) return
    fileFail('')
    try {
      if (!/\.(md|txt|markdown)$/i.test(f.name) || f.size > 150000)
        throw Error('请选择不超过 150 KB 的 TXT 或 Markdown 文件')
      const text = await f.text()
      if (!text.trim() || text.includes('\uFFFD') || text.length > 25000)
        throw Error('请使用 UTF-8 编码，正文限 25,000 字')
      if (body && !(await confirm('使用文件中的内容？', '将替换当前编辑框里的文字。', '替换'))) return
      write(text)
      if (!name) rename(f.name.replace(/\.[^.]+$/, '').slice(0, 55))
    } catch (err) {
      fileFail(err.message)
    } finally {
      e.target.value = ''
    }
  }
  async function submit(data) {
    if (
      visibility === 'team' &&
      !(await confirm(
        '向团队共享这份' + kinds[item.kind] + '？',
        data.department
          ? '仅限' + data.department + '成员和管理员查看及使用。'
          : '当前组织全部成员均可查看和使用。',
        '确认共享'
      ))
    )
      return
    if (
      item.visibility === 'team' &&
      visibility !== 'team' &&
      !(await confirm('停止共享？', '停止后，团队其他成员将无法继续引用。', '停止共享'))
    )
      return
    const result = await act('asset', {
      ...data,
      name,
      body,
      target,
      kind: item.kind,
      id: item.id,
      updated: item.updated,
      visibility,
    })
    close()
    onSaved?.(result.id)
    say('已保存' + kinds[item.kind])
  }
  return (
    <Modal
      title={(item.id ? '编辑' : '新建') + (item.kind === 'doc' ? '知识条目' : kinds[item.kind])}
      close={close}
      wide
    >
      <ActionForm submit={submit} cancel={close} button={visibility === 'team' ? '保存并共享' : '保存'}>
        <Field label="名称">
          <input
            value={name}
            required
            maxLength={55}
            onChange={(e) => rename(e.target.value)}
            placeholder={item.kind === 'doc' ? '例如 品牌用语与商品规范' : '例如 新品上架审核'}
          />
        </Field>
        {item.kind !== 'doc' && (
          <Field
            label="基础能力"
            hint="本地模式套用所选能力的报告格式，自定义步骤作为核对清单。外部模型可以按说明执行。"
          >
            <select value={target} onChange={(e) => base(e.target.value)}>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <div className="row between">
          <b>
            {item.kind === 'doc'
              ? '资料内容'
              : item.kind === 'agent'
                ? '岗位说明与步骤'
                : '工作步骤与交付要求'}
          </b>
          <input type="file" hidden ref={picker} accept=".txt,.md,.markdown" onChange={upload} />
          <button type="button" className="text-btn" onClick={() => picker.current.click()}>
            <FileUp />
            从文件导入
          </button>
        </div>
        <ErrorText message={fileError} />
        <textarea
          aria-label="正文"
          rows={8}
          required
          maxLength={25000}
          placeholder="可粘贴 SOP、品牌手册、商品参数或工作方法。支持 {{商品}} 和 {{任务}} 变量。"
          value={body}
          onChange={(e) => write(e.target.value)}
        />
        <div className="fields">
          <Field label="可见范围">
            <select value={visibility} onChange={(e) => set(e.target.value)}>
              {(!item.author || item.author === s.me.user) && (
                <option value="personal">仅自己可见</option>
              )}
              <option value="draft">团队草稿（管理员可审阅）</option>
              {s.admin && <option value="team">共享给团队</option>}
            </select>
          </Field>
          {visibility === 'team' && (
            <Field label="授权部门">
              <select name="department" defaultValue={item.department || ''}>
                <option value="">全部部门</option>
                {s.team.departments.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </Field>
          )}
        </div>
      </ActionForm>
    </Modal>
  )
}
export function AssetDetail({ item, close, edit }) {
  const { session: s, go, act, confirm, say } = useVira()
  const canEdit = !item.builtin && (s.admin || (item.author === s.me.user && item.visibility !== 'team'))
  async function remove() {
    if (
      !(await confirm('删除「' + item.name + '」？', '删除后无法恢复。此前生成的报告会保留。', '删除'))
    )
      return
    try {
      await act('delete-asset', { id: item.id, updated: item.updated })
      close()
      say('已删除')
    } catch (e) {
      say(e.message, true)
    }
  }
  return (
    <Modal title={item.name} close={close} wide>
      <div className="row">
        <Avatar index={item.avatar} size={42} />
        <div>
          <b>{kinds[item.kind]}</b>
          <p className="muted">
            {item.builtin
              ? 'ViraTeam · 内置'
              : item.authorName +
                ' · ' +
                statuses[item.visibility] +
                (item.department ? ' · ' + item.department : '')}
          </p>
        </div>
      </div>
      <p className="pre">{item.body || item.description}</p>
      {item.example && <div className="notice">示例任务　{item.example}</div>}
      <div className="actions">
        {canEdit && (
          <>
            <button onClick={remove} className="btn danger">
              <Trash2 />
              删除
            </button>
            <button onClick={() => edit(item)} className="btn">
              <PencilLine />
              编辑
            </button>
          </>
        )}
        <CopyButton text={item.body || item.description} />
        {item.visibility !== 'draft' && (
          <button
            className="btn primary"
            onClick={() => {
              close()
              go(launch(item))
            }}
          >
            用于对话 <ArrowRight />
          </button>
        )}
      </div>
    </Modal>
  )
}
export function Market({ type }) {
  const { session: s, go } = useVira()
  const [filter, setFilter] = useState('全部'),
    [search, query] = useState(''),
    [edit, setEdit] = useState(null),
    [detail, inspect] = useState(null)
  const isAgent = type === 'agent',
    word = isAgent ? '助理' : '技能'
  const all = isAgent ? availableAgents(s) : availableSkills(s)
  const options = [
    '全部',
    '我的' + word,
    '团队共享',
    ...new Set(all.filter((a) => a.builtin).map((a) => a.category)),
  ]
  const rows = all
    .filter(
      (a) =>
        filter === '全部' ||
        (filter === '团队共享'
          ? a.visibility === 'team'
          : filter.startsWith('我的')
            ? a.author === s.me.user
            : a.category === filter)
    )
    .filter((a) => (a.name + ' ' + a.description).toLowerCase().includes(search.trim().toLowerCase()))
  const drafts = s.assets.filter(
    (a) => a.kind === type && a.visibility === 'draft' && a.author === s.me.user
  )
  const start = () => setEdit({ kind: type })
  return (
    <div className="page market">
      <div className="market-hero">
        <div>
          <small>
            <i />
            {isAgent ? 'AI AGENT' : 'SKILL'}
          </small>
          <h1>{isAgent ? '专业的事，交给专属助理' : '常用的步骤，整理成技能'}</h1>
          <p>
            {isAgent
              ? '挑选跨境助理，也可以按团队流程创建一位。'
              : '选好技能，带上商品与资料，在对话里使用。'}
          </p>
        </div>
        <button className="hero-tip" onClick={start}>
          <div>
            <span>
              <Sparkles />
            </span>
            {isAgent ? '创建专属助理' : '创建团队技能'}
          </div>
          <p>{isAgent ? '选择基础能力，补充岗位职责和交付要求。' : '导入 SOP，保存自己的操作方法。'}</p>
        </button>
        <button className="hero-tip" onClick={() => go(isAgent ? '/app/skills' : '/app/knowledge')}>
          <div>
            <span>{isAgent ? <Layers3 /> : <Library />}</span>
            {isAgent ? '搭配跨境技能' : '引用知识库'}
          </div>
          <p>
            {isAgent
              ? '从选品到脚本，挑选可复用的操作步骤。'
              : '把产品资料和品牌手册放进同一个工作空间。'}
          </p>
        </button>
      </div>
      <div className="toolbar">
        <h2>精选{word}</h2>
        <SearchBox value={search} set={query} placeholder={'搜索' + word + '名称或描述'} />
      </div>
      <Tabs choices={options} set={setFilter} value={filter} />
      <div className="market-grid">
        {!search && ['全部', '我的' + word].includes(filter) && (
          <div className="market-card new-card">
            <div className="row">
              <span className="add-tile">
                <Plus />
              </span>
              <h3>创建自定义{word}</h3>
            </div>
            <p>写下你熟悉的工作流程，或上传一份 TXT、Markdown 文件。</p>
            <button className="btn" onClick={start}>
              <PencilLine />
              手动填写或导入
            </button>
          </div>
        )}
        {rows.map((a) => (
          <article key={a.id} className="market-card">
            <button className="card-content" onClick={() => inspect(a)}>
              <div className="row">
                {isAgent ? (
                  <Avatar index={a.avatar} size={38} />
                ) : (
                  <span className="skill-tile">{a.builtin ? <Layers3 /> : <FileText />}</span>
                )}
                <h3>{a.name}</h3>
              </div>
              <p>{a.description}</p>
            </button>
            <div className="row between">
              <span className="muted">{a.builtin ? a.category : statuses[a.visibility]}</span>
              <button className="call" onClick={() => go(launch(a))}>
                {isAgent ? '召唤' : '使用'} <ArrowRight />
              </button>
            </div>
          </article>
        ))}
      </div>
      {!rows.length && (
        <Empty title="没有匹配的内容">
          <button
            className="text-btn"
            onClick={() => {
              query('')
              setFilter('全部')
            }}
          >
            查看全部
          </button>
        </Empty>
      )}
      {!!drafts.length && (
        <section className="drafts">
          <h2>我的草稿</h2>
          {drafts.map((d) => (
            <button className="bar" key={d.id} onClick={() => inspect(d)}>
              <FileText />
              {d.name}
              <span>待共享</span>
            </button>
          ))}
        </section>
      )}
      {edit && (
        <AssetEditor
          item={edit}
          close={() => setEdit(null)}
          onSaved={() => {
            setFilter('我的' + word)
            query('')
          }}
        />
      )}
      {detail && (
        <AssetDetail
          item={detail}
          close={() => inspect(null)}
          edit={(a) => {
            inspect(null)
            setEdit(a)
          }}
        />
      )}
    </div>
  )
}
export function Knowledge({ admin = false }) {
  const { session: s } = useVira()
  const [filter, set] = useState('全部'),
    [search, query] = useState(''),
    [edit, setEdit] = useState(null),
    [detail, inspect] = useState(null)
  const all = s.assets.filter((a) => (admin ? a.visibility !== 'personal' : a.kind === 'doc'))
  const rows = all
    .filter((a) => filter === '全部' || (admin ? a.kind === filter : a.visibility === filter))
    .filter((a) => (a.name + ' ' + a.body).toLowerCase().includes(search.trim().toLowerCase()))
  return (
    <div className="page">
      <div className="toolbar">
        <div>
          <h1>{admin ? '企业资产' : '跨境知识库'}</h1>
          <p className="sub">
            {admin
              ? '审阅团队草稿，编辑可见范围或停止共享。'
              : '保存商品与品牌资料，在对话中选择需要引用的条目。'}
          </p>
        </div>
        <div className="row wrap">
          {(admin
            ? [
                ['agent', '助理'],
                ['skill', '技能'],
                ['doc', '知识'],
              ]
            : [['doc', '知识条目']]
          ).map(([k, t]) => (
            <button
              key={k}
              className={'btn ' + (k === 'doc' ? 'primary' : '')}
              onClick={() => setEdit({ kind: k, visibility: admin ? 'draft' : 'personal' })}
            >
              <Plus />
              新建{t}
            </button>
          ))}
        </div>
      </div>
      <div className="toolbar">
        <Tabs value={filter} set={set} choices={['全部', ...Object.entries(admin ? kinds : statuses)]} />
        <SearchBox value={search} set={query} placeholder="搜索名称或正文" />
      </div>
      {rows.length ? (
        <div className="lib-grid">
          {rows.map((a) => (
            <button className="file-card" key={a.id} onClick={() => inspect(a)}>
              <div className="row between">
                <span className="lib-icon">
                  {a.kind === 'agent' ? (
                    <UserRoundCog />
                  ) : a.kind === 'skill' ? (
                    <BlocksIcon />
                  ) : (
                    <BookOpen />
                  )}
                </span>
                <span className={'tag ' + (a.visibility === 'team' ? 'green' : '')}>
                  {statuses[a.visibility]}
                  {a.department ? ' · ' + a.department : ''}
                </span>
              </div>
              <h3>{a.name}</h3>
              <p>{a.body}</p>
              <div className="row between">
                <small>
                  {a.authorName} · {when(a.updated)}
                </small>
                <ArrowRight />
              </div>
            </button>
          ))}
        </div>
      ) : (
        <Empty icon={BookOpen} title="暂无相关资料">
          新建一条知识，或调整筛选条件。
        </Empty>
      )}
      {edit && <AssetEditor item={edit} close={() => setEdit(null)} />}
      {detail && (
        <AssetDetail
          item={detail}
          close={() => inspect(null)}
          edit={(a) => {
            inspect(null)
            setEdit(a)
          }}
        />
      )}
    </div>
  )
}
const BlocksIcon = Layers3
