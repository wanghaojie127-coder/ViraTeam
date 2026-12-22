import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { dataCsv, readCsv, validateRows, productsOf, summarize, pct, fmt } from '../shared/commerce.mjs'
import { agents, sampleRows, sampleCreators } from '../shared/catalog.mjs'
import { inferAgent, prepare, localReport } from '../server/reports.mjs'

test('Excel-compatible templates round trip, including escaped @ handles', () => {
  for (const [type, expected] of [
    ['products', sampleRows],
    ['creators', sampleCreators],
  ]) {
    const file = readFileSync(new URL('../public/samples/' + type + '.csv', import.meta.url), 'utf8')
    assert.deepEqual(readCsv(file, type), expected)
    assert.deepEqual(readCsv(dataCsv(type, expected), type), expected)
  }
  assert.match(dataCsv('products', [['=2+2', 'store', 10, 1, 1]]), /'=2\+2/)
})
test('Chinese and English headers and optional numbers', () => {
  const rows = readCsv('product,price,channel,sales,cost\n"Case, small",12.5,Store,10,2.5', 'products')
  assert.deepEqual(rows[0].slice(0, 9), ['Case, small', 'Store', 12.5, 2.5, 10, null, null, null, null])
  assert.deepEqual(validateRows(rows, 'products'), rows)
  const p = productsOf(rows)
  assert.equal(p[0].profit, 100)
  assert.equal(p[0].growth, null)
  assert.equal(p[0].margin, 0.8)
  assert.equal(summarize(p).ads, null)
  assert.equal(pct(p[0].growth), '—')
  assert.equal(fmt(null), '—')
})
test('rejects malformed, duplicate, non-numeric or incomplete exports', () => {
  const row = '商品,平台,单价,单位成本,销量\nA,Amazon,20,5,7'
  for (const v of [
    '',
    row.replace('平台', '货号'),
    row.replace('平台', '商品'),
    row + '\nA,Amazon,1,1,1',
    row.replace('20', '-1'),
    row.replace('20', '1e9'),
    row + ',9',
    row + 'x',
    row + '.5',
    row.replace('Amazon', ''),
  ])
    assert.throws(() => readCsv(v, 'products'), v)
  assert.throws(() => readCsv('达人,类目,粉丝数,互动率,市场\nKim,日用,30,105%,美国', 'creators'))
  assert.throws(() => validateRows(Array(1001).fill(sampleRows[0]), 'products'))
  assert.throws(() => validateRows([[{}, 'X', 1, 2, 3, null, null, null, null, '', '', '']], 'products'))
})
test('unit economics reconcile across positive and negative rows', () => {
  const rows = readCsv(
    '商品,平台,单价,单位成本,销量,上期销量,广告费,其他费用\n杯子,Amazon,25,10,20,10,40,10\n背包,TikTok Shop,30,16,5,8,75,5',
    'products'
  )
  const p = productsOf(rows)
  assert.deepEqual(summarize(p), { units: 25, revenue: 650, ads: 115, profit: 240, comparable: true })
  assert.deepEqual(
    p.map((x) => [x.profit, pct(x.growth)]),
    [
      [250, '100.0%'],
      [-10, '-37.5%'],
    ]
  )
  assert.equal(summarize(productsOf()).profit, 24933.5)
  assert.equal(summarize(productsOf()).revenue, 53218.8)
})
test('zero baseline, zero sales and missing fees do not cause fake rates', () => {
  const products = readCsv('商品,平台,单价,单位成本,销量,上期销量\nA,Shop,25,10,0,0', 'products')
  const p = productsOf(products)[0]
  assert.equal(p.margin, null)
  assert.equal(p.growth, null)
  const text = localReport(
    prepare({ input: { agent: 'insight', prompt: '分析' }, assets: [], history: [], products })
  )
  assert.match(text, /尚未扣除/)
  assert.doesNotMatch(text, /Infinity|NaN/)
})
test('eight local workflows produce relevant drafts without network', () => {
  const goals = {
    scout: '前 3 条',
    listing: 'VISIBLE WINDOW',
    script: '15 秒',
    creator: '@lily.example',
    visual: 'A+ 详情页',
    insight: '分平台表现',
    growth: '七天执行表',
    prompt: '9:16 vertical',
  }
  for (const a of agents) {
    const ctx = prepare({
      input: { agent: a.id, prompt: a.example },
      assets: [],
      history: [],
      exampleProducts: true,
      exampleCreators: true,
    })
    const report = localReport(ctx)
    assert.ok(report.includes(goals[a.id]), a.id)
    assert.match(report, /示例商品/)
    assert.doesNotMatch(report, /undefined|NaN/)
    if (a.id === 'growth') assert.ok(ctx.filtered.every((x) => x.platform === 'TikTok Shop'))
  }
  assert.equal(inferAgent('给我一个视频提示词'), 'prompt')
  assert.equal(inferAgent('选品建议'), 'scout')
})
test('context uses selected SKU and notes, rejects unrelated references', () => {
  const base = {
    assets: [{ id: 'one', kind: 'doc', name: '规范', body: '核对 {{商品}} 的参数' }],
    history: [],
    exampleProducts: true,
  }
  const report = localReport(
    prepare({ ...base, input: { agent: 'script', prompt: '做 30 秒视频', product: 1, doc: 'one' } })
  )
  assert.match(report, /核对 折叠旅行收纳包 的参数/)
  assert.match(report, /30 秒/)
  assert.throws(() => prepare({ ...base, input: { agent: 'script', prompt: '写视频', doc: 'other' } }))
  assert.throws(() => prepare({ ...base, input: { agent: 'script', prompt: '写视频', product: 80 } }))
})
test('example listings have five English points and samples never override imports', () => {
  for (const [product, row] of sampleRows.entries()) {
    const input = { agent: 'listing', prompt: '撰写五点', product }
    const text = localReport(prepare({ input, history: [], assets: [], exampleProducts: true }))
    assert.ok(text.includes(row[10]))
    assert.match(text, /5\. [A-Z]/)
    assert.doesNotMatch(text, /请补充/)
    const imported = [row[0], row[1], ...row.slice(2, 9), '', '', '']
    const custom = localReport(
      prepare({
        input: { ...input, product: 0 },
        products: [imported],
        history: [],
        assets: [],
        exampleProducts: false,
      })
    )
    assert.ok(!custom.includes(row[10]))
    assert.match(custom, /请补充/)
  }
})
test('product matching distinguishes short SKU names, longer names, and literal template text', () => {
  const products = readCsv(
    '商品,平台,单价,单位成本,销量\nA,Amazon,8,2,12\n杯,Amazon,7,5,8\n保温杯,Amazon,7,3,22',
    'products'
  )
  const from = (prompt) =>
    prepare({ input: { agent: 'insight', prompt }, products, history: [], assets: [] })
  assert.equal(from('Amazon 报表').filtered.length, 3)
  assert.equal(from('SKU A 的销售额').product.name, 'A')
  assert.equal(from('分析保温杯').product.name, '保温杯')
  const asset = { kind: 'doc', name: '须知', body: '确认 {{任务}} 的细节' }
  const ctx = from('本次 $&')
  assert.ok(localReport({ ...ctx, shared: [asset] }).includes('确认 本次 $& 的细节'))
})
