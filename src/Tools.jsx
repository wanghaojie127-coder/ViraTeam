import { useRef, useState } from 'react'
import {
  Upload,
  Download,
  Database,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  FileText,
  RotateCcw,
  ArrowUpRight,
  Library,
} from 'lucide-react'
import { agents, creatorHeaders, productHeaders } from '../shared/catalog.mjs'
import { fmt, pct, readCsv, productsOf, creatorsOf, summarize, topRows } from '../shared/commerce.mjs'
import {
  useVira,
  when,
  number,
  Modal,
  ActionForm,
  Field,
  Empty,
  ErrorText,
  Tabs,
  SearchBox,
  CsvButton,
  CopyButton,
  download,
} from './common.jsx'
import { Report } from './Chat.jsx'
import { RowEditor } from './RowEditor.jsx'

export function Stats({ items }) {
  return (
    <div className="stats">
      {items.map(([t, v, h]) => (
        <div key={t}>
          <span>{t}</span>
          <strong>{v}</strong>
          {h && <small>{h}</small>}
        </div>
      ))}
    </div>
  )
}
export function Table({ headers, rows, empty = '暂无记录', size = 12 }) {
  const [page, turn] = useState(0)
  const count = Math.max(Math.ceil(rows.length / size), 1),
    effective = Math.min(page, count - 1)
  return (
    <div className="data-table">
      <div className="scroll-table">
        <table>
          <thead>
            <tr>
              {headers.map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(effective * size, effective * size + size).map((cols, i) => (
              <tr key={i}>
                {cols.map((cell, j) => (
                  <td key={j}>{cell ?? '—'}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && <Empty title={empty} />}
      {count > 1 && (
        <div className="paginate">
          共 {rows.length} 条{' '}
          <button
            className="icon"
            aria-label="上一页"
            disabled={!effective}
            onClick={() => turn(effective - 1)}
          >
            <ChevronLeft />
          </button>
          {effective + 1} / {count}
          <button
            className="icon"
            aria-label="下一页"
            disabled={effective + 1 === count}
            onClick={() => turn(effective + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      )}
    </div>
  )
}
const units = { products: '商品', creators: '达人' }
export function DataHub() {
  const { session: s, act, go, say, confirm } = useVira()
  const [type, set] = useState('products'),
    [filter, query] = useState(''),
    [sort, order] = useState('profit'),
    [incoming, preview] = useState(null),
    [error, fail] = useState(''),
    [channel, pick] = useState('')
  const current = s[type],
    picker = useRef(),
    reading = useRef(0)
  const [editor, edit] = useState(null)
  const editRow = (index) => edit({ type, current, index })
  function saved(message) {
    query('')
    pick('')
    fail('')
    edit(null)
    say(message)
  }
  const product = type === 'products'
  const whole = product ? productsOf(current.rows) : creatorsOf(current.rows)
  const matches = whole.filter(
    (x) =>
      [x.name, x.category, x.market, x.platform]
        .join(' ')
        .toLowerCase()
        .includes(filter.toLowerCase().trim()) &&
      (!channel || x.platform === channel)
  )
  const rows = product ? topRows(matches, sort) : topRows(matches, 'engagement')
  const total = product ? summarize(rows) : null
  const headers = product ? productHeaders : creatorHeaders
  const meta = product
    ? ['商品', '渠道', '销量', '环比', '销售额', '广告费', '预估贡献利润', '利润率', '操作']
    : [...creatorHeaders, '操作']
  const editAction = (p) =>
    s.admin &&
    !current.example && (
      <button className="text-btn" onClick={() => editRow(p.index)}>
        编辑
      </button>
    )
  const content = rows.map((p) =>
    product
      ? [
          p.name,
          p.platform,
          number(p.units),
          pct(p.growth),
          fmt(p.revenue),
          fmt(p.ads),
          <b className={p.profit < 0 ? 'loss' : 'gain'}>{fmt(p.profit)}</b>,
          pct(p.margin),
          <div className="row">
            {editAction(p)}
            <button
              className="text-btn"
              onClick={() => go('/app/chat?agent=insight&product=' + p.index)}
            >
              去分析 <ArrowRight />
            </button>
          </div>,
        ]
      : [
          p.name,
          p.category,
          number(p.followers),
          p.engagement + '%',
          p.market,
          <div className="row">
            {editAction(p)}
            <button className="text-btn" onClick={() => go('/app/creators?creator=' + p.index)}>
              记入看板 <ArrowRight />
            </button>
          </div>,
        ]
  )
  async function importFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const version = ++reading.current
    fail('')
    try {
      if (file.size > 750000) throw Error('CSV 文件不能超过 750 KB')
      const text = await file.text()
      if (text.includes('\uFFFD')) throw Error('请将 CSV 另存为 UTF-8 编码')
      if (reading.current !== version) return
      const parsed = readCsv(text, type)
      fail('')
      preview({ rows: parsed, name: file.name, type, version: current.version })
    } catch (err) {
      if (reading.current === version) fail(err.message)
    }
  }
  async function reset() {
    if (
      !(await confirm(
        '恢复示例' + units[type] + '？',
        '当前团队导入的这份数据将被替换。请先导出需要保留的表格。',
        '恢复示例'
      ))
    )
      return
    try {
      await act('dataset', { type, reset: true, version: current.version })
      query('')
      pick('')
      say('已恢复示例数据')
    } catch (err) {
      fail(err.message)
    }
  }
  return (
    <div className="page tools">
      <div className="toolbar">
        <div>
          <h1>数据连接</h1>
          <p className="sub">录入商品、店铺报表和达人名单，供团队助理使用。</p>
        </div>
        {s.admin && (
          <div className="row wrap">
            <button className="btn" onClick={() => editRow()}>
              <Plus />
              手动添加
            </button>
            <a className="btn" href={'/samples/' + type + '.csv'} download>
              <Download />
              下载模板
            </a>
            <input hidden type="file" accept=".csv,text/csv" ref={picker} onChange={importFile} />
            <button className="btn primary" onClick={() => picker.current.click()}>
              <Upload />
              导入 CSV
            </button>
          </div>
        )}
      </div>
      <Tabs
        choices={Object.entries(units)}
        set={(t) => {
          reading.current++
          set(t)
          query('')
          pick('')
          fail('')
        }}
        value={type}
      />
      <div className="source-info">
        <Database />
        <div>
          <b>{current.name}</b>
          <p>
            {current.example ? '虚构示例 · 未连接线上店铺' : when(current.updated) + ' 更新'}　
            {current.rows.length} 条
            {product ? ' · ' + (current.example ? '金额为美元' : '沿用表内币种') : ''}
          </p>
        </div>
        <div className="row wrap">
          <CsvButton rows={[headers, ...current.rows]} name={units[type] + '数据'} label="导出原表" />
          {!current.example && s.admin && (
            <button className="btn" onClick={reset}>
              <RotateCcw />
              恢复示例
            </button>
          )}
        </div>
      </div>
      {error && <ErrorText message={error} />}
      {product && (
        <Stats
          items={[
            ['销售额', fmt(total.revenue)],
            ['销量', number(total.units) + ' 件'],
            ['广告费', fmt(total.ads)],
            ['预估贡献利润', fmt(total.profit)],
          ]}
        />
      )}
      <div className="toolbar">
        <div className="row wrap">
          <SearchBox value={filter} set={query} placeholder={'搜索' + units[type] + '、渠道或类目'} />
          {product && (
            <>
              <select aria-label="平台筛选" value={channel} onChange={(e) => pick(e.target.value)}>
                <option value="">全部平台</option>
                {[...new Set(whole.map((p) => p.platform))].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
              <select aria-label="商品排序" value={sort} onChange={(e) => order(e.target.value)}>
                <option value="profit">按贡献利润</option>
                <option value="units">按销量</option>
                <option value="growth">按环比</option>
                <option value="revenue">按销售额</option>
              </select>
            </>
          )}
        </div>
        <button
          className="text-btn"
          onClick={() => go('/app/chat?agent=' + (product ? 'scout' : 'creator'))}
        >
          {product ? '打开选品助理' : '筛选合作达人'}
          <ArrowRight />
        </button>
      </div>
      <Table key={type + channel + filter} headers={meta} rows={content} />
      <p className="notes">
        {product
          ? '贡献利润 =（单价 − 单位成本）× 销量 − 广告费 − 其他费用。未填写的费用不扣除。请使用同币种、同周期数据。'
          : '互动率填写百分数，例如 5.5 表示 5.5%。合作名单只用于本系统，不会自动发送消息。'}{' '}
        {!s.admin && '请联系管理员更新团队数据。'}
      </p>
      {editor && <RowEditor record={editor} close={() => edit(null)} saved={saved} />}
      {incoming && (
        <Modal
          title={'预览导入 · ' + incoming.rows.length + ' 条' + units[type]}
          wide
          close={() => preview(null)}
        >
          <ActionForm
            submit={async () => {
              await act('dataset', incoming)
              query('')
              pick('')
              fail('')
              preview(null)
              say('导入成功，团队数据已更新')
            }}
            button="确认替换"
            cancel={() => preview(null)}
          >
            <p className="notice">
              将用「{incoming.name}」替换当前组织的{units[type]}表，所有成员均可见。此处显示前 5
              条，历史报告内容保持原样。
            </p>
            <Table headers={headers} rows={incoming.rows.slice(0, 5)} />
          </ActionForm>
        </Modal>
      )}
    </div>
  )
}
const stages = ['待联系', '已邀约', '已回复', '合作中', '已结束']
export function Creators() {
  const { session: s, act, query, go, confirm, say } = useVira()
  const [filter, set] = useState('全部'),
    [search, find] = useState('')
  const [editing, edit] = useState(() => {
    const creator = s.creators.rows[query.get('creator')]
    return Array.isArray(creator) ? { name: creator[0] } : null
  })
  const rows = s.leads.filter(
    (l) =>
      (filter === '全部' || l.stage === filter) &&
      (l.name + l.product + l.notes).toLowerCase().includes(search.toLowerCase())
  )
  const close = () => {
    edit(null)
    if (query.has('creator')) go('/app/creators', true)
  }
  async function remove() {
    if (!(await confirm('删除该合作记录？', '删除后不会影响导入的达人名单。', '删除'))) return
    try {
      await act('delete-lead', { id: editing.id })
      close()
      say('记录已删除')
    } catch (e) {
      say(e.message, true)
    }
  }
  return (
    <div className="page tools">
      <div className="toolbar">
        <div>
          <h1>达人合作看板</h1>
          <p className="sub">跟进团队的合作进度。所有状态手动记录，系统不会代发邀约。</p>
        </div>
        <button onClick={() => edit({})} className="btn primary">
          <Plus />
          新增合作
        </button>
      </div>
      <Stats
        items={[
          ['合作记录', s.leads.length],
          ['涉及达人', new Set(s.leads.map((l) => l.name)).size],
          ['待联系', s.leads.filter((l) => l.stage === stages[0]).length],
          ['合作中', s.leads.filter((l) => l.stage === stages[3]).length],
        ]}
      />
      <div className="toolbar">
        <Tabs choices={['全部', ...stages]} set={set} value={filter} />
        <SearchBox value={search} set={find} placeholder="搜索达人、商品或备注" />
      </div>
      <Table
        headers={['达人', '商品', '当前阶段', '备注', '更新时间', '操作']}
        rows={rows.map((l) => [
          l.name,
          l.product,
          <span className="tag">{l.stage}</span>,
          <span title={l.notes}>{l.notes.slice(0, 24) || '—'}</span>,
          when(l.updated),
          <button className="text-btn" onClick={() => edit(l)}>
            更新进度
          </button>,
        ])}
      />
      <div className="toolbar">
        <button className="btn" onClick={() => go('/app/chat?agent=creator')}>
          起草英文邀约 <ArrowUpRight />
        </button>
        <CsvButton
          name="达人合作记录"
          rows={[
            ['达人', '商品', '阶段', '备注', '更新时间'],
            ...rows.map((l) => [l.name, l.product, l.stage, l.notes, new Date(l.updated).toISOString()]),
          ]}
        />
      </div>
      {editing && (
        <Modal title={editing.id ? '更新合作进度' : '新增合作'} close={close}>
          <ActionForm
            submit={async (data) => {
              await act('lead', { ...data, id: editing.id })
              set('全部')
              find('')
              close()
              say('已保存合作进度')
            }}
            cancel={close}
          >
            <Field label="达人名称">
              <input name="name" required list="handles" maxLength={100} defaultValue={editing.name} />
            </Field>
            <datalist id="handles">
              {s.creators.rows.map(([n]) => (
                <option key={n}>{n}</option>
              ))}
            </datalist>
            <Field label="合作商品">
              <input
                name="product"
                required
                list="goods"
                maxLength={100}
                defaultValue={editing.product}
              />
            </Field>
            <datalist id="goods">
              {s.products.rows.map(([n], i) => (
                <option key={i}>{n}</option>
              ))}
            </datalist>
            <Field label="阶段">
              <select name="stage" defaultValue={editing.stage}>
                {stages.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </Field>
            <Field label="备注">
              <textarea name="notes" rows={4} maxLength={2000} defaultValue={editing.notes} />
            </Field>
            {editing.id && (s.admin || editing.user === s.me.user) && (
              <button className="text-btn danger" onClick={remove} type="button">
                删除这条记录
              </button>
            )}
          </ActionForm>
        </Modal>
      )}
    </div>
  )
}
export function Results() {
  const { session: s, act, confirm, go, say } = useVira()
  const [search, find] = useState(''),
    [mine, set] = useState('全部'),
    [detail, show] = useState(null)
  const rows = s.results.filter(
    (x) =>
      (mine === '全部' || x.user === s.me.user) &&
      (x.title + x.body + x.author).toLowerCase().includes(search.trim().toLowerCase())
  )
  async function remove() {
    if (
      !(await confirm('撤回团队成果？', '其他成员将无法再查看这份共享内容，个人对话仍然保留。', '撤回'))
    )
      return
    try {
      await act('withdraw', { id: detail.id })
      show(null)
      say('成果已撤回')
    } catch (e) {
      say(e.message, true)
    }
  }
  return (
    <div className="page">
      <div className="toolbar">
        <div>
          <h1>团队成果</h1>
          <p className="sub">当前组织中由同事主动分享的报告、脚本和运营方案。</p>
        </div>
        <button className="btn primary" onClick={() => go('/app/chat')}>
          <Plus />
          新建对话
        </button>
      </div>
      <div className="toolbar">
        <Tabs choices={['全部', '我分享的']} set={set} value={mine} />
        <SearchBox value={search} set={find} placeholder="搜索成果或作者" />
      </div>
      <div className="lib-grid">
        {rows.map((r) => (
          <button key={r.id} className="file-card" onClick={() => show(r)}>
            <div className="row">
              <span className="lib-icon">
                <FileText />
              </span>
              <span className="muted">{r.name}</span>
            </div>
            <h3>{r.title}</h3>
            <p>
              {r.body
                .replace(/[#*|>]/g, ' ')
                .replace(/^-\s/gm, '')
                .slice(0, 170)}
            </p>
            <div className="row between">
              <small>
                {r.author} · {when(r.created)}
              </small>
              <ArrowRight />
            </div>
          </button>
        ))}
      </div>
      {!rows.length && (
        <Empty icon={Library} title="暂无匹配的成果">
          在对话回复中点击「分享至团队」，成果就会出现在这里。
        </Empty>
      )}
      {detail && (
        <Modal title={detail.title} wide close={() => show(null)}>
          <Report body={detail.body} />
          <div className="actions">
            {(s.admin || detail.user === s.me.user) && (
              <button className="btn danger" onClick={remove}>
                撤回
              </button>
            )}
            <CopyButton text={detail.body} />
            <button className="btn" onClick={() => download(detail.body, detail.title + '.md')}>
              <Download />
              下载
            </button>
            <button className="btn primary" onClick={() => go('/app/chat?result=' + detail.id)}>
              用于新对话
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
export function Routines() {
  const { session: s, go, act, say, confirm } = useVira()
  const [editing, edit] = useState(false)
  const [which, choose] = useState('insight')
  async function toggle(r, remove = false) {
    if (remove && !(await confirm('删除此任务？', '已生成的报告会保留在个人对话里。', '删除'))) return
    try {
      await act(remove ? 'delete-routine' : 'toggle-routine', { id: r.id })
      say(remove ? '任务已删除' : r.enabled ? '任务已暂停' : '任务已启用')
    } catch (e) {
      say(e.message, true)
    }
  }
  return (
    <div className="page tools">
      <div className="toolbar">
        <div>
          <h1>定时任务</h1>
          <p className="sub">使用最新导入的数据定期生成本地报告，结果保存在个人对话。</p>
        </div>
        <button className="btn primary" onClick={() => edit(true)}>
          <Plus />
          新建任务
        </button>
      </div>
      <div className="notice">
        仅执行本地计算和模板，每次消耗 1 个内部积分。服务运行时每 30
        秒检查一次，停机错过多次只补一次。不会请求外部模型。
      </div>
      <Table
        headers={['任务', '周期', '下次运行', '状态', '上次结果', '操作']}
        rows={s.routines.map((r) => [
          r.title,
          '每 ' + r.days + ' 天',
          when(r.due),
          r.enabled ? '运行中' : '已暂停',
          r.last?.startsWith('!') ? (
            r.last.slice(1)
          ) : r.last && s.messages.some((m) => m.thread === r.last) ? (
            <button className="text-btn" onClick={() => go('/app/chat?thread=' + r.last)}>
              查看报告
            </button>
          ) : (
            '—'
          ),
          <div className="row">
            <button className="text-btn" onClick={() => toggle(r)}>
              {r.enabled ? '暂停' : '启用'}
            </button>
            <button className="icon" aria-label="删除任务" onClick={() => toggle(r, true)}>
              <Trash2 />
            </button>
          </div>,
        ])}
        empty="还没有定时任务"
      />
      {editing && (
        <Modal title="新建本地任务" close={() => edit(false)}>
          <ActionForm
            button="保存并启用"
            cancel={() => edit(false)}
            submit={async (data) => {
              await act('routine', { ...data, due: new Date(data.due).getTime() })
              edit(false)
              say('本地任务已创建')
            }}
          >
            <Field label="任务名称">
              <input name="title" required placeholder="每周经营复盘" maxLength={80} />
            </Field>
            <Field label="跨境助理">
              <select name="agent" value={which} onChange={(e) => choose(e.target.value)}>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="任务说明">
              <textarea
                key={which}
                rows={3}
                name="prompt"
                maxLength={3000}
                required
                defaultValue={agents
                  .find((a) => a.id === which)
                  .example.replaceAll('5ml 香水分装瓶', () => s.products.rows[0][0])}
              />
            </Field>
            <Field label="首次运行时间（本机时区）">
              <input name="due" type="datetime-local" required />
            </Field>
            <Field label="执行周期">
              <select name="days" defaultValue="7">
                <option value="1">每天</option>
                <option value="7">每 7 天</option>
                <option value="30">每 30 天</option>
              </select>
            </Field>
          </ActionForm>
        </Modal>
      )}
    </div>
  )
}
