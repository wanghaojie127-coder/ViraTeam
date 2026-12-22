import { useState, useEffect, useRef } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  ArrowUp,
  Download,
  ChevronDown,
  Pencil,
  BookOpen,
  ShoppingBag,
  UsersRound,
  ArrowRight,
  RotateCcw,
  CirclePlus,
  Layers3,
  FileSpreadsheet,
  Sparkles,
  X,
} from 'lucide-react'
import { agents, costs, sources } from '../shared/catalog.mjs'
import { productsOf } from '../shared/commerce.mjs'
import { available, availableAgents, availableSkills } from './Library.jsx'
import {
  Modal,
  Field,
  Avatar,
  CopyButton,
  ActionForm,
  Spin,
  when,
  useVira,
  download,
  ErrorText,
} from './common.jsx'
import './chat.css'

const overrides = {
  img: ({ alt }) => <span>{alt || '图片链接已隐藏'}</span>,
  a: ({ children }) => <span>{children}</span>,
  table: ({ children }) => (
    <div className="report-table">
      <table>{children}</table>
    </div>
  ),
}
export function Report({ body }) {
  return (
    <div className="report">
      <Markdown remarkPlugins={[remarkGfm]} components={overrides} skipHtml>
        {body}
      </Markdown>
    </div>
  )
}
function OutputEdit({ message: m, share, close }) {
  const { act, say } = useVira()
  return (
    <Modal title={share ? '分享成果给团队' : '编辑交付内容'} wide close={close}>
      <ActionForm
        button={share ? '确认分享' : '保存修改'}
        cancel={close}
        submit={async (data) => {
          await act(share ? 'share' : 'edit', { id: m.id, ...data })
          close()
          say(share ? '已加入团队成果' : '修改已保存')
        }}
      >
        {share && (
          <>
            <p className="notice">
              仅分享下方的文字和标题。组织内所有成员都可以查看、复制和下载，请先移除不宜共享的信息。
            </p>
            <Field label="标题">
              <input name="title" required maxLength={80} defaultValue={m.prompt.slice(0, 42)} />
            </Field>
          </>
        )}
        <Field label="正文 · 支持 Markdown">
          <textarea name="body" rows={14} required maxLength={50000} defaultValue={m.answer} />
        </Field>
      </ActionForm>
    </Modal>
  )
}
function Message({ message: m, reuse }) {
  const [edit, set] = useState('')
  const agent = agents.find((a) => a.id === m.agent)
  return (
    <article className="message">
      <div className="asked">
        <p>{m.prompt}</p>
      </div>
      <div className="response-head">
        <Avatar index={agent?.avatar} size={32} />
        <b>{m.name}</b>
        <span>{sources[m.mode]}</span>
        <time>{when(m.created)}</time>
      </div>
      {m.context.refs.length > 0 && <div className="refs">引用 · {m.context.refs.join('、')}</div>}
      <Report body={m.answer} />
      <div className="message-actions">
        <CopyButton text={m.answer} compact />
        <button title="编辑" aria-label="编辑回复" className="icon" onClick={() => set('edit')}>
          <Pencil />
        </button>
        <button
          title="下载 Markdown"
          aria-label="下载 Markdown"
          className="icon"
          onClick={() => download(m.answer, m.prompt.slice(0, 38) + '.md')}
        >
          <Download />
        </button>
        <button title="再次编辑任务" aria-label="再次编辑任务" className="icon" onClick={() => reuse(m)}>
          <RotateCcw />
        </button>
        <button className="btn" onClick={() => set('share')}>
          <UsersRound />
          分享至团队
        </button>
      </div>
      {edit && <OutputEdit message={m} share={edit === 'share'} close={() => set('')} />}
    </article>
  )
}
function Decision({ preview, submit, close }) {
  const [checked, set] = useState(false)
  const { model, body } = preview
  return (
    <Modal title="检查模型请求与费用" wide close={close}>
      <div className="form">
        <p>
          将向 <b>{model.id}</b> 提交一次文本生成，请核对服务商、输入和输出上限。预览 5
          分钟内有效，仅可提交一次。
        </p>
        <div className="notice">
          {model.url}
          <br />
          {model.pricing}。本次上限 {body.max_tokens} 个输出 token，另计输入费用。内部用量 {costs.model}{' '}
          积分。
        </div>
        <p className="sub">
          请求最多包含匹配的前 40 条商品、达人任务的前 50 条名单和最近 3
          轮对话。请展开下方内容核对实际范围。
        </p>
        <details>
          <summary>查看即将发送的全部内容</summary>
          <pre className="request-body">{JSON.stringify(body, null, 2)}</pre>
        </details>
        <label className="check">
          <input type="checkbox" checked={checked} onChange={(e) => set(e.target.checked)} />
          我已核对发送内容和服务商费率，同意本次数据传输与可能产生的费用。
        </label>
        <div className="actions">
          <button className="btn" onClick={close}>
            取消
          </button>
          <button className="btn primary" disabled={!checked} onClick={submit}>
            确认发送一次
          </button>
        </div>
      </div>
    </Modal>
  )
}
export default function Chat() {
  const { session: s, go, act, query, say } = useVira()
  const thread = query.get('thread')
  const messages = s.messages.filter((m) => m.thread === thread),
    last = messages.at(-1)
  const all = availableAgents(s),
    docs = available(s.assets, 'doc'),
    skills = availableSkills(s)
  const products = productsOf(s.products.rows)
  const firstSkill = skills.find((x) => x.id === (query.get('skill') || last?.context.skill))
  const first = all.find((x) => x.id === (query.get('agent') || last?.agent || firstSkill?.target))
  const [agent, choose] = useState(first?.id || 'auto')
  const [skill, selectSkill] = useState(firstSkill?.id || ''),
    [doc, selectDoc] = useState(
      docs.find((d) => d.id === (query.get('doc') || last?.context.doc))?.id || ''
    )
  const [product, selectProduct] = useState(() => {
    if (query.has('product') && products[Number(query.get('product'))]) return query.get('product')
    const i = products.findIndex(
      (p) =>
        p.name === last?.product && (!last?.context.platform || p.platform === last.context.platform)
    )
    return i >= 0 ? String(i) : ''
  })
  const sharedResult = s.results.find((r) => r.id === query.get('result'))
  const [mode, model] = useState('local'),
    [input, type] = useState(() =>
      sharedResult ? '请参考这份团队成果，继续完善。\n' + sharedResult.body.slice(0, 5500) : ''
    ),
    [waiting, busy] = useState(false)
  const [error, fail] = useState(''),
    [picker, pick] = useState(false),
    [approval, review] = useState(null)
  useEffect(() => {
    if (query.has('result') && !sharedResult) fail('这份团队成果已撤回或不可用。')
    else if (sharedResult?.body.length > 5500) say('成果较长，已载入前 5,500 字，请核对后提交。')
  }, [sharedResult?.id, say])
  const area = useRef(),
    scroll = useRef()
  const selected = all.find((a) => a.id === agent),
    base = agents.find((a) => a.id === (selected?.target || agent))
  const attached = skills.find((t) => t.id === skill),
    knowledge = docs.find((d) => d.id === doc)
  const creative = ['listing', 'script', 'prompt', 'visual'].includes(base?.id)
  const productKey = product !== '' ? products[+product] : null
  const suggestions = selected
    ? [selected.example, ...(base?.suggestions || [])]
    : [agents[0].example, agents[1].example, agents[2].example]
  const suggestionText = (text) =>
    text.replaceAll('5ml 香水分装瓶', () => productKey?.name || products[0].name)
  const fill = (text) => {
    if (!productKey && (creative || text.includes('5ml 香水分装瓶'))) selectProduct('0')
    type(suggestionText(text))
    fail('')
    area.current?.focus()
  }
  function useSkill(val) {
    selectSkill(val)
    const a = skills.find((x) => x.id === val)
    if (a) choose(a.target)
  }
  function useAgent(val) {
    choose(val)
    if (attached?.target !== val) selectSkill('')
  }
  function reuse(m) {
    type(m.prompt)
    useAgent(all.some((a) => a.id === m.agent) ? m.agent : 'auto')
    selectDoc(docs.find((d) => d.id === m.context.doc)?.id || '')
    selectSkill(skills.find((d) => d.id === m.context.skill)?.id || '')
    const i = products.findIndex(
      (p) => p.name === m.product && (!m.context.platform || p.platform === m.context.platform)
    )
    selectProduct(i < 0 ? '' : String(i))
    area.current?.focus()
  }
  useEffect(() => {
    if (!scroll.current) return
    const node = scroll.current,
      lastMessage = node.querySelector('article.message:last-of-type')
    if (waiting) {
      node.scrollTop = node.scrollHeight
      return
    }
    if (lastMessage)
      node.scrollTop = Math.max(
        0,
        lastMessage.getBoundingClientRect().top - node.getBoundingClientRect().top + node.scrollTop - 24
      )
  }, [last?.id, waiting])
  useEffect(() => {
    const t = area.current
    if (t) {
      t.style.height = 'auto'
      t.style.height = Math.min(t.scrollHeight, 180) + 'px'
    }
  }, [input])
  async function send(confirmed = null) {
    if (waiting || !input.trim()) return
    fail('')
    busy(true)
    review(null)
    const args = confirmed?.args || {
      thread,
      agent,
      skill,
      doc,
      mode,
      prompt: input.trim(),
      product: product === '' ? null : Number(product),
      version: s.products.version,
    }
    try {
      if (mode === 'model' && !confirmed) {
        const preview = await act('preview', args)
        review({ preview, args })
        return
      }
      const r = await act('task', {
        ...args,
        ...(confirmed ? { confirm: true, approval: confirmed.preview.token } : {}),
      })
      type('')
      if (thread !== r.thread) go('/app/chat?thread=' + r.thread)
    } catch (e) {
      fail(e.message)
      if (e.message.startsWith('请选择商品')) pick(true)
    } finally {
      busy(false)
    }
  }
  return (
    <div className={'chat' + (last ? '' : ' fresh')}>
      <div ref={scroll} className="chat-scroll">
        {last ? (
          <div className="chat-column">
            {messages.map((m) => (
              <Message key={m.id} message={m} reuse={reuse} />
            ))}
            {waiting && (
              <div className="row pending">
                <Spin />
                正在处理…
              </div>
            )}
          </div>
        ) : (
          <div className="chat-intro">
            <Avatar index={selected?.avatar} size={68} />
            <h1>{selected?.name || '今天想完成什么工作？'}</h1>
            <p>{selected?.description || '选择一位跨境助理，或直接描述你的选品、内容和运营任务。'}</p>
          </div>
        )}
      </div>
      <div className="composer-container">
        {error && <ErrorText message={error} />}
        <div className="composer">
          <div className="composer-context">
            <label className="agent-select">
              <Avatar index={selected?.avatar} size={23} />
              <span>{selected?.name || '自动匹配助理'}</span>
              <ChevronDown />
              <select aria-label="选择助理" value={agent} onChange={(e) => useAgent(e.target.value)}>
                <option value="auto">自动匹配助理</option>
                {all.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            {[
              [productKey?.name, selectProduct],
              [attached?.name, selectSkill],
              [knowledge?.name, selectDoc],
            ].map(
              ([text, clear], i) =>
                text && (
                  <button className="context-tag" key={i} onClick={() => clear('')}>
                    <span>{text}</span>
                    <X />
                  </button>
                )
            )}
          </div>
          <textarea
            aria-label="输入任务"
            rows={2}
            ref={area}
            value={input}
            onChange={(e) => type(e.target.value)}
            disabled={waiting}
            maxLength={6000}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                send()
              }
            }}
            placeholder={
              last ? '继续提问，或选择另一位助理…' : '输入任务，或点击下方示例开始。Shift + Enter 换行'
            }
          />
          <div className="composer-tools">
            <button className="icon" aria-label="选择商品、技能或知识" onClick={() => pick(true)}>
              <CirclePlus />
            </button>
            <button className="tool-label" onClick={() => pick(true)}>
              <ShoppingBag />
              商品
            </button>
            <button className="tool-label" onClick={() => pick(true)}>
              <Layers3 />
              技能
            </button>
            <button className="tool-label" onClick={() => pick(true)}>
              <BookOpen />
              知识库
            </button>
            <label className="mode-select">
              {mode === 'local' ? '本地模式' : s.model?.id}
              <ChevronDown />
              <select
                aria-label="选择模型"
                value={mode}
                onChange={(e) => {
                  if (e.target.value === 'settings') {
                    pick('settings')
                    return
                  }
                  model(e.target.value)
                }}
              >
                <option value="local">本地分析与模板</option>
                {s.model && <option value="model">{s.model.id}</option>}
                <option value="settings">模型设置与说明</option>
              </select>
            </label>
            <button
              className="send"
              title="发送"
              aria-label="发送任务"
              disabled={!input.trim() || waiting}
              onClick={() => send()}
            >
              {waiting ? <Spin /> : <ArrowUp />}
            </button>
          </div>
        </div>
        {!last && (
          <div className="suggestions">
            {suggestions.filter(Boolean).map((v) => (
              <button key={v} onClick={() => fill(v)}>
                <Sparkles />
                {suggestionText(v)}
              </button>
            ))}
          </div>
        )}
        <div className="chat-note">
          <button onClick={() => go('/app/data')}>
            {s.products.example ? '示例商品' : s.products.name}
          </button>{' '}
          · {mode === 'local' ? '本地计算与模板，不调用外部模型' : '确认后发送，服务商可能收费'} ·{' '}
          {costs[mode]} 积分/次
        </div>
      </div>
      {picker === true && (
        <Modal title="添加任务资料" close={() => pick(false)}>
          <div className="form">
            {error.startsWith('请选择商品') && <p className="notice">{error}</p>}
            <Field
              label="商品"
              hint={
                s.products.example
                  ? '当前使用示例商品。可在「数据连接」手动添加或导入自己的 CSV。'
                  : '来自 ' + s.products.name
              }
            >
              <select
                value={product}
                onChange={(e) => {
                  selectProduct(e.target.value)
                  fail('')
                }}
              >
                <option value="">按问题匹配 / 全部商品</option>
                {products.map((p) => (
                  <option key={p.index} value={p.index}>
                    {p.name} · {p.platform}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="技能" hint="选择技能后会一并切换到对应的基础助理。">
              <select value={skill} onChange={(e) => useSkill(e.target.value)}>
                <option value="">不添加</option>
                {skills.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="知识库">
              <select value={doc} onChange={(e) => selectDoc(e.target.value)}>
                <option value="">不引用</option>
                {docs.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </Field>
            {knowledge && <p className="notice">{knowledge.body.slice(0, 280)}</p>}
            <div className="actions">
              <button className="btn" onClick={() => go('/app/data')}>
                <FileSpreadsheet />
                数据连接
              </button>
              <button className="btn primary" onClick={() => pick(false)}>
                完成
              </button>
            </div>
          </div>
        </Modal>
      )}
      {picker === 'settings' && (
        <Modal title="选择生成方式" close={() => pick(false)}>
          <div className="form">
            <h3>本地模式</h3>
            <p>
              使用表格计算与内容模板。可识别商品名、平台、视频时长等常用输入，不具备通用对话能力。自定义说明会列为核对项。
            </p>
            <h3>自定义文本模型</h3>
            <p>
              {s.model
                ? '当前可用 ' + s.model.id + ' · ' + s.model.url
                : s.demo
                  ? '体验组织仅开放本地模式。请在自建组织中配置自己的模型。'
                  : '请由部署者在服务端配置模型地址、名称、密钥和组织授权。'}
            </p>
            {s.admin && (
              <button className="btn" onClick={() => go('/admin/settings')}>
                查看组织配置 <ArrowRight />
              </button>
            )}
          </div>
        </Modal>
      )}
      {approval && (
        <Decision preview={approval.preview} submit={() => send(approval)} close={() => review(null)} />
      )}
    </div>
  )
}
