import { createContext, useContext, useEffect, useId, useRef, useState } from 'react'
import { X, Search, Check, Copy, LoaderCircle, ArrowDownToLine } from 'lucide-react'
import Papa from 'papaparse'
export const Context = createContext(null)
export const useVira = () => useContext(Context)
export const number = (n) => Number(n).toLocaleString('zh-CN')
export const when = (time) =>
  new Date(time).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
export function Brand({ small = false }) {
  const { go } = useVira()
  return (
    <a
      className={'brand' + (small ? ' small' : '')}
      href="/enterprise"
      onClick={(e) => {
        e.preventDefault()
        go('/enterprise')
      }}
      aria-label="ViraTeam 首页"
    >
      <img src="/images/bot.png" alt="" />
      <span>
        Vira<b>Team</b>
      </span>
    </a>
  )
}
export function Avatar({ index, size = 36 }) {
  if (!Number.isInteger(index) || index < 0)
    return <img width={size} height={size} src="/images/bot.png" alt="" className="bot-icon" />
  return (
    <span
      aria-hidden="true"
      className="avatar"
      style={{
        width: size,
        height: size,
        backgroundPosition: ((index % 4) * 100) / 3 + '% ' + (Math.floor(index / 4) % 2) * 100 + '%',
      }}
    />
  )
}
export function Modal({ title, children, close, wide = false }) {
  const ref = useRef(),
    id = useId()
  useEffect(() => {
    const d = ref.current
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      aria-labelledby={id}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
      className={wide ? 'wide' : ''}
    >
      <div className="modal-wrap">
        <div className="modal-title">
          <h2 id={id}>{title}</h2>
          <button type="button" aria-label="关闭" className="icon" onClick={close}>
            <X />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </dialog>
  )
}
export function SearchBox({ value, set, placeholder = '搜索' }) {
  return (
    <label className="searchbox">
      <Search size={16} />
      <input
        type="search"
        aria-label={placeholder}
        value={value}
        onChange={(e) => set(e.target.value)}
        placeholder={placeholder}
      />
    </label>
  )
}
export function Tabs({ choices, value, set }) {
  return (
    <div className="tabs">
      {choices.map((c) => {
        let [key, label] = Array.isArray(c) ? c : [c, c]
        return (
          <button
            key={key}
            aria-pressed={value === key}
            className={value === key ? 'selected' : ''}
            onClick={() => set(key)}
          >
            {label}
          </button>
        )
      })}
    </div>
  )
}
export function Spin() {
  return <LoaderCircle className="spin" aria-label="处理中" />
}
export function Empty({ title = '暂无内容', children, icon: Icon = Search }) {
  return (
    <div className="empty">
      <Icon />
      <h3>{title}</h3>
      {children}
    </div>
  )
}
export function CopyButton({ text, label = '复制', compact = false }) {
  const [ok, set] = useState(false)
  const { say } = useVira()
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      set(true)
      setTimeout(() => set(false), 1700)
    } catch {
      say('复制失败，请手动选择文字复制', true)
    }
  }
  return (
    <button type="button" title={label} className={compact ? 'icon' : 'btn'} onClick={copy}>
      {ok ? <Check /> : <Copy />}
      {!compact && (ok ? '已复制' : label)}
    </button>
  )
}
export function download(text, name, mime = 'text/markdown') {
  const url = URL.createObjectURL(new Blob([text], { type: mime + ';charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name.replace(/[\\/:*?"<>|\n]/g, '_')
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
export function CsvButton({ rows, name, label = '导出 CSV' }) {
  return (
    <button
      className="btn"
      disabled={rows.length < 2}
      onClick={() =>
        download('\ufeff' + Papa.unparse(rows, { escapeFormulae: true }), name + '.csv', 'text/csv')
      }
    >
      <ArrowDownToLine />
      {label}
    </button>
  )
}
export function Field({ label, hint, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  )
}
export function ErrorText({ message }) {
  return message ? (
    <p className="error" role="alert">
      {message}
    </p>
  ) : null
}
export function ActionForm({
  submit,
  children,
  className = 'form',
  button = '保存',
  disabled = false,
  cancel,
}) {
  const [busy, set] = useState(false),
    [error, setError] = useState('')
  return (
    <form
      className={className}
      onSubmit={async (e) => {
        e.preventDefault()
        if (busy || disabled) return
        set(true)
        setError('')
        try {
          await submit(Object.fromEntries(new FormData(e.currentTarget)))
        } catch (ex) {
          setError(ex.message)
        } finally {
          set(false)
        }
      }}
    >
      {children}
      <ErrorText message={error} />
      <div className="actions">
        {cancel && (
          <button type="button" className="btn" onClick={cancel}>
            取消
          </button>
        )}
        <button disabled={disabled || busy} className="btn primary" type="submit">
          {busy && <Spin />}
          {button}
        </button>
      </div>
    </form>
  )
}
