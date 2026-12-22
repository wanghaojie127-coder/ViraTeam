import Papa from 'papaparse'
import { productHeaders, creatorHeaders, sampleRows, sampleCreators } from './catalog.mjs'

const specs = {
  products: [
    ['商品', '商品名称', 'product', 'name', 'sku'],
    ['平台', 'platform', 'channel'],
    ['单价', '售价', 'price'],
    ['单位成本', '成本', 'cost', 'unitcost'],
    ['销量', '销售量', 'units', 'sales', 'quantity'],
    ['上期销量', 'previous', 'lastunits'],
    ['广告费', '广告支出', 'ads', 'adspend'],
    ['其他费用', 'other', 'fees'],
    ['访客', '访客数', 'visitors'],
    ['卖点', 'features'],
    ['英文品名', 'englishname', 'english'],
    ['类目', 'category'],
  ],
  creators: [
    ['达人', '达人名称', 'creator', 'handle'],
    ['类目', 'category'],
    ['粉丝数', 'followers'],
    ['互动率(%)', '互动率', 'engagement', 'engagement(%)'],
    ['市场', 'market', 'country'],
  ],
}
const clean = (s) =>
  String(s ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]/g, '')
export function dataCsv(type, rows) {
  return (
    '\ufeff' +
    Papa.unparse([type === 'products' ? productHeaders : creatorHeaders, ...rows], {
      escapeFormulae: true,
    })
  )
}
export function readCsv(text, type) {
  if (typeof text !== 'string' || text.length > 750000) throw Error('请导入小于 750 KB 的 CSV 文件')
  const { data, errors } = Papa.parse(text.replace(/^\ufeff/, ''), {
    skipEmptyLines: 'greedy',
    delimitersToGuess: [',', '\t', ';'],
  })
  if (errors.length) throw Error('无法解析 CSV，请检查分隔符和引号，使用 UTF-8 编码')
  const head = data.shift()?.map(clean) || []
  if (head.includes('') || new Set(head).size !== head.length) throw Error('列名为空或重复，请检查首行')
  const aliases = specs[type]
  if (!aliases) throw Error('请选择数据类型')
  let indices = aliases.map((names) => head.findIndex((n) => names.includes(n)))
  const missing = aliases.filter((_, i) => indices[i] < 0 && i < 5).map((names) => names[0])
  if (missing.length) throw Error('缺少必填列 ' + missing.join('、'))
  return validateRows(
    data.map((row, i) => {
      if (row.length !== head.length) throw Error('第 ' + (i + 2) + ' 行列数与表头不符')
      return indices.map((j) => (row[j] ?? '').replace(/^'(?=[=+@-])/, ''))
    }),
    type
  )
}
export function validateRows(data, type) {
  const creators = type === 'creators'
  if (!Array.isArray(data) || data.length < 1 || data.length > 1000)
    throw Error('每次可导入 1–1,000 行记录')
  const seen = new Set()
  return data.map((row, i) => {
    const fail = (msg) => {
      throw Error('第 ' + (i + 2) + ' 行' + msg)
    }
    if (!Array.isArray(row) || row.length !== specs[type]?.length) fail('列数不正确')
    const values = row.map((v, j) => {
      const input = typeof v === 'number' || typeof v === 'string' ? String(v).trim() : ''
      const label = specs[type][j][0]
      if (!input && j < 5) fail(label + '不能为空')
      if (input.length > (j === 9 ? 500 : 100) || /[\r\n\u0000]/.test(input))
        fail(label + '内容过长或包含换行')
      if (j < 2 || j > (creators ? 3 : 8)) return input
      if (input === '') return null
      const n = creators && j === 3 ? input.replace(/%$/, '') : input
      const integer = creators ? j === 2 : [4, 5, 8].includes(j)
      if (
        !/^\d+(\.\d{1,4})?$/.test(n) ||
        +n > 100000000 ||
        (integer && !Number.isInteger(+n)) ||
        (creators && j === 3 && +n > 100)
      )
        fail(
          label +
            '格式错误，请使用非负' +
            (integer ? '整数' : '数字') +
            (creators && j === 3 ? '（0–100）' : '')
        )
      return +n
    })
    const id = clean(values[0]) + (creators ? '' : '|' + clean(values[1]))
    if (seen.has(id)) fail('与之前的记录重复，请先按' + (creators ? '达人' : '商品和平台') + '合并')
    seen.add(id)
    return values
  })
}
export function productsOf(rows = sampleRows) {
  return rows.map(
    (
      [name, platform, price, cost, units, previous, ads, other, visitors, features, english, category],
      index
    ) => {
      const revenue = round(price * units),
        profit = round((price - cost) * units - (ads ?? 0) - (other ?? 0))
      return {
        name,
        platform,
        price,
        cost,
        units,
        previous,
        ads,
        other,
        visitors,
        features,
        english,
        category,
        index,
        revenue,
        profit,
        growth: previous > 0 ? (units - previous) / previous : null,
        margin: revenue ? profit / revenue : null,
        conversion: visitors > 0 ? units / visitors : null,
      }
    }
  )
}
export const creatorsOf = (rows = sampleCreators) =>
  rows.map(([name, category, followers, engagement, market], index) => ({
    name,
    category,
    followers,
    engagement,
    market,
    index,
  }))
export const fmt = (n) =>
  n == null ? '—' : n.toLocaleString('zh-CN', { maximumFractionDigits: 2, minimumFractionDigits: 2 })
export const pct = (n) => (n == null ? '—' : (n * 100).toFixed(1) + '%')
const round = (n) => Math.round((n + Number.EPSILON) * 10000) / 10000
export function total(rows, k) {
  return round(rows.reduce((sum, v) => sum + (v[k] ?? 0), 0))
}
export const summarize = (rows) => ({
  units: total(rows, 'units'),
  revenue: total(rows, 'revenue'),
  profit: total(rows, 'profit'),
  ads: rows.every((r) => r.ads != null) ? total(rows, 'ads') : null,
  comparable: rows.every((r) => r.previous != null),
})
export function topRows(rows, sort = 'profit') {
  return [...rows].sort(
    (a, b) => (b[sort] ?? -Infinity) - (a[sort] ?? -Infinity) || b.revenue - a.revenue
  )
}
