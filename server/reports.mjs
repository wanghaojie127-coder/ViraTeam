import { agents, skills } from '../shared/catalog.mjs'
import { productsOf, creatorsOf, fmt, pct, summarize, topRows, total } from '../shared/commerce.mjs'

const cell = (x) =>
  String(x ?? '—')
    .replaceAll('|', '\\|')
    .replaceAll('\n', ' ')
function table(head, rows) {
  return [head, head.map(() => '---'), ...rows]
    .map((r) => '| ' + r.map(cell).join(' | ') + ' |')
    .join('\n')
}
const by = (items, id, label) => {
  const item = items.find((x) => x.id === id)
  if (!item) throw Error(label + '不存在或没有使用权限，请重新选择')
  return item
}
export function inferAgent(text) {
  const pairs = [
    ['prompt', /提示词|prompt/i],
    ['script', /口播|分镜|短视频|脚本|拍摄视频/],
    ['creator', /达人|邀约|建联|网红/],
    ['visual', /视觉|详情页|a\+|主图|拍摄清单/i],
    ['listing', /listing|五点|标题|关键词|搜索词/i],
    ['scout', /选品|试卖|推荐|利润排行/],
    ['growth', /tiktok|投放|运营|推广/i],
    ['insight', /利润|分析|销售|数据|复盘|下滑|报表|销量|经营/],
  ]
  return pairs.find((p) => p[1].test(text))?.[0]
}
function findProduct(products, text) {
  const norm = (s) => s.toLowerCase().replace(/\s/g, '')
  const query = norm(text)
  const matches = (n) => {
    if (!n) return false
    if (/^[a-z0-9]+$/i.test(n))
      return text
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .includes(n.toLowerCase())
    return query.includes(norm(n))
  }
  return [...products]
    .sort((a, b) => b.name.length - a.name.length)
    .find((p) => [p.name, p.english, p.name.replace(/^[0-9 .]+(ml|g|kg|oz|l)\s*/i, '')].some(matches))
}
function pipeline(input, assets, history) {
  const optional = (v, k) =>
    v
      ? by(
          [...skills, ...assets].filter((i) => i.kind === k),
          v,
          k === 'doc' ? '知识条目' : '技能'
        )
      : null
  const skill = optional(input.skill, 'skill'),
    doc = optional(input.doc, 'doc')
  const id =
    input.agent && input.agent !== 'auto'
      ? input.agent
      : skill?.target || inferAgent(input.prompt) || history.at(-1)?.agent || 'scout'
  const agent = by([...agents, ...assets.filter((i) => i.kind === 'agent')], id, '助理')
  const target = by(agents, skill?.target || agent.target || agent.id, '基础能力')
  return { agent, target, skill, doc }
}
export function prepare({
  input,
  assets,
  history,
  products,
  creators,
  exampleProducts,
  exampleCreators,
}) {
  const { agent, target, skill, doc } = pipeline(input, assets, history)
  const list = productsOf(products)
  const prompt = input.prompt
  const product = input.product == null ? findProduct(list, prompt) : list[input.product]
  if (input.product != null && !product) throw Error('所选商品不存在，请重新选择')
  const platformNames = [...new Set(list.map((p) => p.platform))]
  const relevant = platformNames.filter((p) =>
    prompt.toLowerCase().includes(p.toLowerCase().replace(/ shop$/, ''))
  )
  const filtered = product
    ? [product]
    : relevant.length
      ? list.filter((p) => relevant.includes(p.platform))
      : list
  const people = creatorsOf(creators)
  const shared = [!agent.builtin && agent, skill, doc].filter(Boolean)
  return {
    agent,
    target,
    skill,
    doc,
    prompt,
    people,
    product,
    filtered,
    exampleProducts,
    exampleCreators,
    history,
    shared,
  }
}
function financial({ filtered: rows, prompt, target, exampleProducts }) {
  const s = summarize(rows),
    sort = /按.{0,3}(销量|销售量)/.test(prompt)
      ? 'units'
      : /按.{0,3}(营收|销售额)/.test(prompt)
        ? 'revenue'
        : /按.{0,3}(增长|环比)/.test(prompt)
          ? 'growth'
          : 'profit'
  const ranking = topRows(rows, sort)
  const type = { profit: '贡献利润', units: '销量', growth: '销量环比', revenue: '销售额' }[sort]
  const negative = ranking.filter((p) => p.profit < 0),
    falling = ranking.filter((p) => p.growth < 0)
  const best =
    ranking.find((p) => p.profit > 0 && p.growth >= 0 && p.growth !== null) ??
    ranking.find((p) => p.profit > 0)
  const parts = [
    '## ' + { scout: '选品对比', growth: '店铺运营周计划', insight: '经营复盘' }[target.id],
    `共 ${rows.length} 条商品记录，售出 **${s.units} 件**，销售额 **${fmt(s.revenue)}**，预估贡献利润 **${fmt(s.profit)}**。${s.ads == null ? '部分商品缺少广告费。' : '广告支出 ' + fmt(s.ads) + '。'}`,
  ]
  if (target.id === 'insight') {
    const channels = [...new Set(rows.map((p) => p.platform))].map((platform) => {
      const entries = rows.filter((x) => x.platform === platform),
        data = summarize(entries)
      return [
        platform,
        data.units,
        fmt(data.revenue),
        fmt(data.ads),
        fmt(data.profit),
        data.comparable && total(entries, 'previous')
          ? pct(data.units / total(entries, 'previous') - 1)
          : '—',
      ]
    })
    parts.push(
      '### 分平台表现',
      table(['平台', '销量', '销售额', '广告费', '贡献利润', '环比'], channels)
    )
  }
  const topN = prompt.match(/前\s*([一二三四五六七八九十]|\d+)/)?.[1]
  const requested = Number(topN) || '零一二三四五六七八九十'.indexOf(topN)
  const limit = Math.min(30, requested > 0 ? requested : rows.length)
  parts.push(
    '### 按' + type + '排序' + (rows.length > limit ? ' · 前 ' + limit + ' 条' : ''),
    table(
      ['商品', '平台', '销量', '环比', '销售额', '贡献利润', '利润率'],
      ranking
        .slice(0, limit)
        .map((p) => [
          p.name,
          p.platform,
          p.units,
          pct(p.growth),
          fmt(p.revenue),
          fmt(p.profit),
          pct(p.margin),
        ])
    )
  )
  parts.push(
    '### 下一步',
    [
      best
        ? `- 优先复核 **${best.name}**（${best.platform}）。每件贡献约 ${fmt(best.profit / best.units)}，先查库存与退货率，再决定是否增加预算。`
        : '- 暂时没有正贡献的商品。先核对成本、运费和广告费，暂缓追加投放。',
      negative.length
        ? '- 暂缓加投 ' +
          negative
            .slice(0, 5)
            .map((p) => `${p.name}（亏损 ${fmt(-p.profit)}）`)
            .join('、') +
          '。先核对获客成本和毛利。'
        : '- 当前表内未发现负贡献商品，仍需复核未录入的费用。',
      falling.length
        ? '- 销量下降的商品有 ' +
          topRows(falling, 'growth')
            .reverse()
            .slice(0, 5)
            .map((p) => p.name + '（' + pct(p.growth) + '）')
            .join('、') +
          '。分别对比曝光、点击和下单环节，定位变化来源。'
        : s.comparable
          ? '- 有可比基数的商品未出现销量下滑。'
          : '- 缺少部分上期销量，请补齐后再比较增长。',
    ].join('\n')
  )
  if (target.id === 'growth')
    parts.push(
      '### 七天执行表',
      table(
        ['时间', '动作', '检查点'],
        [
          [
            '周一至周二',
            `检查${best?.name || ranking[0].name}的库存、差评和详情页`,
            '记录当前销量及贡献利润',
          ],
          ['周三至周四', '用相同卖点拍两种开场，控制时长和预算一致', '比较商品点击率与每单成本'],
          [
            '周五至周日',
            '复查素材表现与退货原因，保留有正贡献的版本',
            '样本不足时延长观察，不直接放大预算',
          ],
        ]
      )
    )
  const missing = [
    rows.some((x) => x.ads == null) && '广告费',
    rows.some((x) => x.other == null) && '其他费用',
  ].filter(Boolean)
  parts.push(
    '> 贡献利润 =（单价 − 单位成本）× 销量 − 广告费 − 其他费用。' +
      (missing.length ? '未填的' + missing.join('、') + '尚未扣除。' : '') +
      '上期为 0 或缺失时不算环比。金额' +
      (exampleProducts ? '单位为美元。' : '沿用导入表的统一币种。')
  )
  return parts
}
const profiles = {
  '5ml 香水分装瓶': [
    '把大瓶香水换成随身小瓶',
    '差旅',
    '拿起小瓶，展示余量窗',
    'a travel bag',
    [
      '5ML FORMAT – Carry a small portion of your favorite fragrance.',
      'REFILLABLE DESIGN – Fill it again for your next trip.',
      'VISIBLE WINDOW – Check the remaining level at a glance.',
      'ON THE GO – Keep your scent close on workdays and weekends.',
      'PACKING ROUTINE – Leave the full bottle at home.',
    ],
    'travel perfume sprayer purse fragrance refill',
  ],
  折叠旅行收纳包: [
    '摊开一桌零碎物件',
    '整理行李',
    '展开收纳包，分别放入小物件',
    'a suitcase',
    [
      'FOLDABLE – Fold the organizer down between trips.',
      'DOUBLE ZIPPER – Reach your items from either side.',
      'SEPARATE SECTIONS – Give everyday items a place of their own.',
      'TRAVEL ROUTINE – Keep essentials together when packing.',
      'UNPACK WITH EASE – Open the bag and locate what you need.',
    ],
    'travel storage pouch packing compartments',
  ],
  真空保温杯: [
    '出门前只剩半分钟',
    '通勤',
    '展示旋盖和提手，轻轻提起',
    'a work desk',
    [
      '500ML CAPACITY – Bring a drink along for your day.',
      'TWIST LID – Turn the lid to open and close.',
      'CARRY HANDLE – Pick up your cup with one hand.',
      'AT YOUR DESK – Keep a drink within reach.',
      'DAILY ROUTINE – Bring the tumbler from home to work.',
    ],
    'tumbler carry handle twist lid',
  ],
  便携补光灯: [
    '逆光拍摄时，脸部细节看不清',
    '居家',
    '夹好补光灯，依次展示三档亮度',
    'a filming desk',
    [
      'THREE LIGHT LEVELS – Switch between three brightness settings.',
      'CLIP-ON DESIGN – Attach the light with the built-in clip.',
      'RECHARGEABLE – Recharge between recording sessions.',
      'BEFORE RECORDING – Try each setting and check your framing.',
      'DAILY VIDEO – Adjust the light for your next selfie or video.',
    ],
    'clip on rechargeable selfie light three brightness settings',
  ],
  硅胶洗脸刷: [
    '洗漱台上摆满了瓶瓶罐罐',
    '居家',
    '特写硅胶刷头，演示使用后挂起收纳',
    'a bathroom counter',
    [
      'SILICONE BRUSH – Add a manual brush to your cleansing routine.',
      'SOFT BRUSH HEAD – See the flexible texture up close.',
      'HANGING HOLE – Hang up the brush between uses.',
      'BY THE SINK – Keep the brush close at hand for washing.',
      'AFTER USE – Rinse and hang to dry.',
    ],
    'silicone face cleansing brush soft hanging hole',
  ],
  桌面理线夹: [
    '刚拔下的充电线又滑到桌下',
    '办公',
    '将理线夹贴在桌边，再把不同粗细的线放进卡槽',
    'a work desk',
    [
      'SIX CLIPS – Arrange the six pieces across your workspace.',
      'ADHESIVE BACKING – Peel and attach to a suitable surface.',
      'CABLE SLOTS – Organize cords of different diameters.',
      'DESK SETUP – Position cables near your devices.',
      'WITHIN REACH – Give loose cable ends a place on your desk.',
    ],
    'desk cable organizer adhesive cord clips set of six',
  ],
  帆布通勤包: [
    '临到检票口才开始找钥匙',
    '通勤',
    '打开内置拉链袋放入随身物品，随后上肩展示',
    'a commuter bag',
    [
      'CANVAS FABRIC – A canvas tote for everyday errands.',
      'INNER ZIP POCKET – Separate small items from the main compartment.',
      'WIDE SHOULDER STRAP – Carry the tote over your shoulder.',
      'ON THE WAY – Organize your everyday items before leaving home.',
      'EASY TO FIND – Use the zip pocket for keys or small essentials.',
    ],
    'canvas commuter tote wide shoulder strap inner zipper pocket',
  ],
  便携手机支架: [
    '边看教程边腾出双手',
    '办公',
    '展开支架、调节角度，最后翻转展示硅胶底垫',
    'a work desk',
    [
      'FOLDABLE DESIGN – Fold the stand down for storage.',
      'ADJUSTABLE ANGLE – Set the viewing angle for your routine.',
      'SILICONE BASE PAD – See the silicone pad on the underside.',
      'HANDS-FREE VIEWING – Follow a video with your phone on the stand.',
      'AT YOUR DESK – Position your phone next to your other devices.',
    ],
    'foldable phone stand adjustable viewing angle silicone base pad',
  ],
}
function content(ctx) {
  const { product: p, target, prompt, people } = ctx
  if (!p && target.id !== 'creator')
    return [
      '## 还需要商品信息',
      '请点击输入框下方的「商品」，选择要使用的商品。要写新商品，请在「数据连接」录入资料，或在自定义模型中直接描述需求。',
    ]
  const name = p?.name || '待选商品',
    nameEn = p?.english || name
  const profile = p && ctx.exampleProducts ? profiles[name] : null
  const scene =
    prompt.match(/(旅行|通勤|居家|办公|露营|约会|差旅|健身|送礼|户外|日常)/)?.[1] ||
    profile?.[1] ||
    '日常使用'
  const feature = p?.features?.split(/[,，、;；]/).filter(Boolean) || []
  const demo = feature[0] || '外观与实际尺寸'
  const englishFeatures = feature.filter((f) => /^[\x20-\x7E]+$/.test(f))
  const englishScene =
    {
      旅行: 'travel',
      差旅: 'travel',
      通勤: 'commuting',
      居家: 'use at home',
      办公: 'office use',
      户外: 'outdoor use',
      露营: 'camping',
      健身: 'fitness',
      送礼: 'gifting',
    }[scene] || 'daily use'
  const hook = profile?.[0] || `${scene}时，${name}怎么用？`
  const move = profile?.[2] || '实拍' + demo + '，用手部动作演示'
  const base = ['**商品**　' + name + (p?.features ? '　·　' + p.features : '')]
  switch (target.id) {
    case 'listing': {
      const bullets =
        profile?.[4] ||
        englishFeatures
          .slice(0, 5)
          .map((s) => s.toUpperCase() + ' – ' + nameEn + ' for ' + englishScene + '.')
      const terms = profile?.[5] || [nameEn, ...englishFeatures, englishScene].join(' ').toLowerCase()
      const en = p.english || /^[\x20-\x7E]+$/.test(name)
      return [
        '## Amazon 商品文案草稿',
        ...base,
        '### ' + (en ? '英文标题' : '标题框架'),
        en
          ? nameEn +
            ' for ' +
            englishScene.replace(/\b\w/g, (x) => x.toUpperCase()) +
            (profile
              ? ' and Everyday Use'
              : englishFeatures.length
                ? ', ' + englishFeatures.slice(0, 2).join(', ')
                : '')
          : name + '｜' + demo + '｜' + scene,
        '### 五点描述',
        Array.from(
          { length: 5 },
          (_, i) =>
            `${i + 1}. ${bullets[i] || ['核心规格', '使用方式', '主要卖点', '使用场景', '包装清单'][i] + ' — ' + (feature[i] || '请补充已核实的资料')}`
        ).join('\n'),
        '### 备选搜索词',
        terms,
        '> 以上是从商品资料提取的候选词，未查询平台搜索量。' +
          (!profile ? '未提供英文资料的部分保留中文或标注待补充。' : '') +
          '发布前请对照实物核实。',
      ]
    }
    case 'script': {
      const length = Number(prompt.match(/(\d+)\s*秒/)?.[1]) || 15
      const seconds = Math.min(90, Math.max(6, length))
      const cuts = [0, 0.2, 0.47, 0.8, 1].map((t) => Math.round(t * seconds))
      return [
        '## ' + seconds + ' 秒短视频脚本 · ' + scene,
        ...base,
        table(
          ['时间', '镜头', '口播'],
          [
            ['展示使用前的困扰，切到商品', hook],
            [move, '看看这款' + name + '，' + demo + '。'],
            [
              feature[1] ? '近景展示' + feature[1] : '切到' + scene + '实拍',
              feature[1] ? '再看这里，' + feature[1] + '。' : '放在实际场景里，你会怎么用？',
            ],
            ['定格商品全貌和名称', '想看更多细节？点开商品页。'],
          ].map(([shot, line], i) => [cuts[i] + '–' + cuts[i + 1] + ' s', shot, line])
        ),
        '### 备选开场',
        '以「' + scene + '时，你也遇到过这个麻烦吗？」开头，其他镜头不变，对比两个版本前 3 秒的留存率。',
      ]
    }
    case 'visual':
      return [
        '## A+ 详情页拍摄方案',
        ...base,
        table(
          ['模块', '画面', '英文标题'],
          [
            ['首屏', '正面全貌，背景留白，保留真实比例', nameEn],
            ['细节', '特写展示' + demo, 'A Closer Look'],
            ['场景', '实拍' + scene + '过程，人物手部作尺寸参照', 'Made for ' + englishScene],
            ['用法', move, 'How It Works'],
            ['清单', '将实际随附物品平铺，逐件核对', 'In the Box'],
          ]
        ),
        '### 交付前核对',
        '- 同一商品各角度颜色一致，比例与实物相符。\n- 不把拍摄道具误画成赠品。\n- 规格、配件清单与已确认的商品资料一致。',
      ]
    case 'prompt':
      return [
        '## 视频生成提示词',
        ...base,
        '### 画面指令',
        `${/横|16[:：]9/.test(prompt) ? '16:9 horizontal' : '9:16 vertical'} product video. Open on ${nameEn} in a natural setting for ${englishScene}. A hand picks up the product. Cut to a slow macro close-up, then pull back for the full product in use. Soft daylight from camera left, subtle shadows, realistic scale, steady movement. Finish on a clean packshot with space for a caption.`,
        '### 中文镜头补充',
        move + '。保持' + demo + '在画面中清晰可辨。',
        '### 负面约束',
        'No warped edges, extra parts, invented markings, watermarks, sudden color shifts or impossible hand movements.',
      ]
    case 'creator': {
      const category = people.find((x) => prompt.includes(x.category))?.category || p?.category
      const market = people.find((x) => prompt.includes(x.market))?.market
      const shortlist = people
        .filter((x) => (!category || x.category === category) && (!market || x.market === market))
        .sort((a, b) => b.engagement - a.engagement)
        .slice(0, 10)
      const contact = shortlist[0]?.name || '[creator]'
      return [
        '## 达人合作候选 · ' + (category || '全部类目'),
        shortlist.length
          ? table(
              ['达人', '内容方向', '市场', '粉丝数', '互动率'],
              shortlist.map((c) => [c.name, c.category, c.market, c.followers, c.engagement + '%'])
            )
          : '现有名单里没有匹配的达人。可更换类目，或在「数据连接」补充名单。',
        '### 英文首封邀请',
        `Hi ${contact},\n\nI'm reaching out about a possible collaboration featuring our ${p ? nameEn : '[product]'}. Would you be open to showing how you use it in your own daily routine? We’d love to hear your creative ideas, availability, rates, and terms for content usage.\n\nBest,\n[Your name]`,
        '请核对近期内容、受众市场和报价。名单按录入的互动率排序，邀请仅为草稿。',
      ]
    }
  }
}
export function localReport(ctx) {
  const financialTask = ['scout', 'insight', 'growth'].includes(ctx.target.id)
  const parts = financialTask ? financial(ctx) : content(ctx)
  if (ctx.shared.length) {
    parts.push('### 交付核对清单')
    for (const item of ctx.shared)
      parts.push(
        '**' +
          item.name +
          '**\n\n' +
          item.body
            .slice(0, 1400)
            .replaceAll('{{商品}}', () => ctx.product?.name || '所选商品')
            .replaceAll('{{任务}}', () => ctx.prompt)
            .split('\n')
            .filter(Boolean)
            .map((l) => '- ' + l)
            .join('\n') +
          (item.body.length > 1400 ? '\n- … 其余请查阅原文' : '')
      )
  }
  parts.push(
    '> 本地' +
      (financialTask ? '计算' : '模板') +
      ' · ' +
      (ctx.exampleProducts ? '示例商品' : '已导入商品') +
      (ctx.target.id === 'creator' ? ' · ' + (ctx.exampleCreators ? '示例达人' : '已导入达人') : '') +
      (ctx.shared.length ? ' · 自定义说明作为核对清单，需人工核验。' : '')
  )
  return parts.join('\n\n')
}
