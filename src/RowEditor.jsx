import { useState } from 'react'
import { creatorHeaders, productHeaders } from '../shared/catalog.mjs'
import { validateRows, productsOf, fmt } from '../shared/commerce.mjs'
import { Field, ActionForm, Modal, useVira } from './common.jsx'
import { Trash2 } from 'lucide-react'

export function RowEditor({ record, close, saved }) {
  const { act, confirm } = useVira()
  const { type, current, index } = record
  const product = type === 'products'
  const noun = product ? '商品' : '达人'
  const headers = product ? productHeaders : creatorHeaders
  const numeric = product ? [2, 3, 4, 5, 6, 7, 8] : [2, 3]
  const integer = product ? [4, 5, 8] : [2]
  const hints = product
    ? [
        '例如 旅行收纳包',
        '例如 Amazon',
        '统一币种',
        '每件成本',
        '本期件数',
        '上期件数',
        '本期总额',
        '本期总额',
        '本期访客数',
        '用顿号分隔，可填写中英文',
        '英文标题使用的品名',
        '例如 旅行',
      ]
    : ['例如 @creator', '例如 旅行', '填写整数', '如 5.5 表示 5.5%', '例如 美国']
  const editing = Number.isInteger(index)
  const [values, set] = useState(() => headers.map((_, i) => current.rows[index]?.[i] ?? ''))
  const [error, fail] = useState('')
  const initial = current.example ? [] : current.rows
  const name = current.example ? '团队' + noun + '表（手动录入）' : current.name
  let preview
  try {
    if (product) preview = productsOf(validateRows([values], type))[0]
  } catch {}
  async function remove() {
    const last = initial.length === 1
    if (
      !(await confirm(
        '删除这条' + noun + '记录？',
        last
          ? '这是最后一条记录。删除后会恢复示例数据，所有团队成员都能看到这一变化。'
          : '所有团队成员都将看到这项改动，已有报告不受影响。',
        '确认删除'
      ))
    )
      return
    try {
      await act('dataset', {
        type,
        version: current.version,
        name,
        reset: last,
        rows: initial.filter((_, i) => i !== index),
      })
      saved('记录已删除')
    } catch (e) {
      fail(e.message)
    }
  }
  async function save() {
    let row
    try {
      ;[row] = validateRows([values], type)
    } catch (e) {
      throw Error(e.message.replace(/^第 2 行/, ''))
    }
    const rows = editing ? initial.map((r, i) => (i === index ? row : r)) : [...initial, row]
    validateRows(rows, type)
    await act('dataset', { type, version: current.version, name, rows })
    saved(noun + '已保存，团队数据已更新')
  }
  return (
    <Modal title={(editing ? '编辑' : '手动添加') + noun} wide close={close}>
      <ActionForm submit={save} cancel={close} button="保存到团队">
        <p className="notice">
          {current.example
            ? '保存后会用这条记录新建团队' + noun + '表，示例记录不混入统计。你可以随时恢复示例。'
            : '所有团队成员都能看到保存的改动。'}
          {product ? ' 金额应与团队商品表使用同一币种。' : ''}
        </p>
        <div className="fields">
          {headers.map((label, i) => (
            <Field key={label} label={label + (i < 5 ? ' *' : '')}>
              <input
                name={'column' + i}
                type={numeric.includes(i) ? 'number' : 'text'}
                min={numeric.includes(i) ? 0 : undefined}
                max={numeric.includes(i) ? (!product && i === 3 ? 100 : 100000000) : undefined}
                step={numeric.includes(i) ? (integer.includes(i) ? 1 : 0.0001) : undefined}
                required={i < 5}
                maxLength={i === 9 ? 500 : 100}
                placeholder={hints[i]}
                value={values[i]}
                onChange={(e) => {
                  const next = values.slice()
                  next[i] = e.target.value
                  set(next)
                }}
              />
            </Field>
          ))}
        </div>
        {preview && (
          <p className="notice" role="status">
            销售额 {fmt(preview.revenue)}　·　预估贡献利润 {fmt(preview.profit)}
            {(preview.ads == null || preview.other == null) && '（未填写的费用尚未扣除）'}
          </p>
        )}
        {editing && (
          <div>
            <button className="text-btn danger" type="button" onClick={remove}>
              <Trash2 />
              删除这条记录
            </button>
          </div>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </ActionForm>
    </Modal>
  )
}
