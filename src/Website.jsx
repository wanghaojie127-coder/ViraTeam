import { useEffect, useState } from 'react'
import {
  ArrowRight,
  ChevronDown,
  Minus,
  Plus,
  LayoutGrid,
  ChartNoAxesCombined,
  FileSpreadsheet,
  BookOpen,
  UsersRound,
  MessageSquarePlus,
  Boxes,
  ArrowUpRight,
  ShieldCheck,
} from 'lucide-react'
import { useVira, Brand, ActionForm, Field, Spin, number } from './common.jsx'
import './website.css'
const features = [
  [
    'sop',
    '让团队经验留下来',
    '把老同事的选品流程整理成专属助理。',
    '新人选好商品，就能按同一套步骤完成第一份报告。',
  ],
  [
    'knowledge',
    '共享企业知识库',
    '把产品资料、品牌用语和注意事项放在一起。写文案时直接引用，交稿前还能逐条核对。',
  ],
  ['outputs', '看见团队成果', '选品分析、商品文案、分镜脚本，分享给团队后，其他成员也能接着用。'],
  ['credits', '按需分配 AI 预算', '给不同岗位设置积分额度。用量按人和任务记录，随时调整和导出。'],
  [
    'security',
    '管理数据访问权限',
    '组织之间分开存储业务记录。对话默认仅自己可见，团队资料可以按部门开放。',
  ],
]
const faqs = [
  [
    '我的数据会发给外部模型吗？',
    '默认的本地分析在你部署的 ViraTeam 服务上运行。只有配置好自定义模型，并在对话中确认发送，相关任务、资料和上下文才会发往指定服务商。',
  ],
  [
    '对话记录保存在哪里？',
    '对话保存在运行服务的设备上。你可以从工作台的历史记录里删除对话。主动共享到团队成果的副本需要单独撤回。',
  ],
  [
    '没有模型密钥，可以体验吗？',
    '可以。选品、销售复盘和预算核算会使用实际公式计算。文案和分镜用商品字段与模板生成，你可以继续编辑。',
  ],
  [
    '不同组织的内容可以互相看到吗？',
    '不能。切换团队后，当前账号只能访问该团队授权的资料和自己的对话。服务器维护人员能够访问本机数据库，部署时请妥善保管。',
  ],
  [
    '谁可以管理团队成员和积分？',
    '所有者和管理员可以创建邀请码、建立部门和分配额度。只有所有者可以设置管理员和修改团队总额。',
  ],
  [
    '怎样邀请同事加入？',
    '在企业控制台打开「成员与部门」，创建一次性邀请码，把它交给能访问同一服务的同事。对方注册或登录后，在切换组织窗口输入邀请码。',
  ],
  [
    '能用自己的经营数据吗？',
    '在工作台打开「数据连接」，手动添加商品或达人，也可以下载 CSV 模板批量导入。请先把金额换算为统一币种，并确保比较的是相同时长的销售周期。',
  ],
  [
    '知识库、技能和助理有什么区别？',
    '知识库保存资料，技能描述具体步骤，助理负责某一类工作。创建助理时可以指定基础能力并填写岗位要求。',
  ],
  [
    '怎样把成果分享给团队？',
    '在对话里检查或编辑回复，再点击「分享至团队」。团队可以看到这份成果，不会看到你的其他消息。',
  ],
  [
    '如何查看积分用量？',
    '点击企业控制台里的「用量明细」，按时间或成员筛选，再导出 CSV。积分是团队内部的计数单位，不代表模型费用。',
  ],
  [
    '可以接入自己的模型吗？',
    '支持服务端配置兼容 OpenAI Chat Completions 的文本模型。管理员在部署环境设置地址和密钥，并授权组织使用。密钥不会随网页下发。',
  ],
  [
    '会自动联系达人或发布商品吗？',
    '平台可以帮你筛选人选、起草邀请和记录进度。实际发送、投放和上架仍由你完成。',
  ],
  [
    '能直接同步电商平台销量吗？',
    '当前版本支持手动添加或用 CSV 导入商品和达人数据。平台名称用来区分渠道，不会使用你的店铺账号登录或抓取实时数据。',
  ],
]
function Header() {
  const { session, go, enter } = useVira()
  const [tools, set] = useState(false)
  useEffect(() => {
    const close = (e) => {
      if (e.key === 'Escape' || (e.type === 'pointerdown' && !e.target.closest('.site-menu'))) set(false)
    }
    window.addEventListener('keydown', close)
    window.addEventListener('pointerdown', close)
    return () => {
      window.removeEventListener('keydown', close)
      window.removeEventListener('pointerdown', close)
    }
  }, [])
  const navigate = (path) => () => {
    set(false)
    go(path)
  }
  return (
    <>
      <button className="promo" onClick={() => enter('/app/chat?agent=scout')}>
        <div className="promo-in">
          <div className="mini-brand">
            <img src="/images/bot.png" alt="" />
            ViraTeam
          </div>
          <div className="promo-title">
            对话选品，<em>跨平台</em>对比商品表现
          </div>
          <span className="promo-line">用一张表分析 Amazon · TikTok · Shopee</span>
          <img className="promo-bot" src="/images/bot.png" alt="" />
          <span className="promo-try">
            免费体验 <ArrowRight size={16} />
          </span>
        </div>
      </button>
      <header className="web-header">
        <div className="web-top">
          <Brand />
          <nav aria-label="页面导航">
            <button onClick={() => enter('/app/agents')}>电商助理</button>
            <button onClick={navigate('/enterprise#workflow')}>工作方式</button>
            <button onClick={() => enter('/app/skills')}>技能与连接</button>
            <div
              className="site-menu"
              onMouseEnter={() => set(true)}
              onMouseLeave={() => set(false)}
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) set(false)
              }}
            >
              <button
                aria-expanded={tools}
                onClick={(e) => {
                  if (e.detail === 0 || !matchMedia('(hover: hover)').matches) set((v) => !v)
                  else set(true)
                }}
              >
                跨境工具 <ChevronDown size={16} />
              </button>
              {tools && (
                <div className="web-sub">
                  {[
                    [ChartNoAxesCombined, '选品利润分析', '/app/chat?agent=scout'],
                    [FileSpreadsheet, '商品数据导入', '/app/data'],
                    [UsersRound, '达人合作看板', '/app/creators'],
                  ].map(([Icon, t, path]) => (
                    <button
                      key={path}
                      onClick={() => {
                        set(false)
                        enter(path)
                      }}
                    >
                      <Icon size={17} />
                      {t}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button onClick={navigate('/enterprise')}>企业版</button>
            <button onClick={navigate('/pricing')}>定价</button>
            <button onClick={navigate('/enterprise#faq')}>常见问题</button>
          </nav>
          <button className="mob-pricing" onClick={navigate('/pricing')}>
            定价
          </button>
          <button className="site-login" onClick={navigate(session ? '/app/agents' : '/login')}>
            {session ? '进入工作台' : '登录/注册'}
          </button>
        </div>
      </header>
    </>
  )
}
function Footer() {
  const { go, enter, session } = useVira()
  return (
    <footer className="web-foot">
      <div className="foot-grid">
        <div className="foot-brand">
          <Brand />
          <h3>跨境电商 AI 数字助理</h3>
          <p>把选品、内容和数据分析放进团队日常工作，留下可以复用的经验。</p>
        </div>
        <div>
          <h3>功能介绍</h3>
          <button onClick={() => enter('/app/agents')}>电商助理</button>
          <button onClick={() => go('/enterprise#workflow')}>工作方式</button>
          <button onClick={() => enter('/app/skills')}>跨境技能</button>
        </div>
        <div>
          <h3>企业服务</h3>
          <button onClick={() => go('/pricing')}>版本与费用</button>
          <button onClick={() => go('/enterprise#privacy')}>数据与权限</button>
          <button onClick={() => go('/enterprise#faq')}>常见问题</button>
        </div>
        <div>
          <h3>常用工具</h3>
          <button onClick={() => enter('/app/data')}>数据连接</button>
          <button onClick={() => enter('/app/knowledge')}>团队知识库</button>
          <button onClick={() => enter('/app/results')}>团队成果</button>
        </div>
        <div className="foot-links">
          <button onClick={() => enter('/app/chat')}>
            <MessageSquarePlus />
            <span>
              新建对话<small>开始一次电商任务</small>
            </span>
            <ArrowUpRight />
          </button>
          <button onClick={() => enter(session?.me.role === 'member' ? '/app/results' : '/admin')}>
            <Boxes />
            <span>
              {session?.me.role === 'member' ? '团队成果' : '企业控制台'}
              <small>查看团队工作空间</small>
            </span>
            <ArrowUpRight />
          </button>
        </div>
      </div>
      <div className="foot-credit">
        ViraTeam © {new Date().getFullYear()}
        <span>跨境电商团队工作台</span>
      </div>
    </footer>
  )
}
function Intro() {
  const { session, enter, go, opening } = useVira()
  const [active, setActive] = useState(0),
    [more, setMore] = useState(false),
    [menu, set] = useState(false)
  useEffect(() => {
    const close = (e) => {
      if (e.key === 'Escape' || (e.type === 'pointerdown' && !e.target.closest('.launch'))) set(false)
    }
    window.addEventListener('keydown', close)
    window.addEventListener('pointerdown', close)
    return () => {
      window.removeEventListener('keydown', close)
      window.removeEventListener('pointerdown', close)
    }
  }, [])
  return (
    <>
      <section className="hero">
        <div className="site-wrap hero-inner">
          <div className="hero-text">
            <h1>
              整个团队，
              <br />
              共用一个 <em>AI 工作台</em>。
            </h1>
            <p>
              共享商品知识，复用运营经验，
              <span className="hero-break">统一管理团队成果与 AI 预算。</span>
            </p>
            <div className="hero-ctas">
              <div className="launch">
                <button className="black-cta" aria-expanded={menu} onClick={() => set(!menu)}>
                  {opening ? <Spin /> : '启动 ViraTeam'}
                  <ChevronDown size={15} />
                </button>
                {menu && (
                  <div className="web-sub">
                    <button onClick={() => enter('/app/agents')}>
                      <LayoutGrid />
                      助理工作台
                    </button>
                    {session?.me.role !== 'member' && (
                      <button onClick={() => enter('/admin')}>
                        <ShieldCheck />
                        企业控制台
                      </button>
                    )}
                    <button onClick={() => enter('/app/knowledge')}>
                      <BookOpen />
                      跨境知识库
                    </button>
                  </div>
                )}
              </div>
              <button
                className="white-cta"
                onClick={() => (session ? go('/app/chat') : enter('/app/agents'))}
              >
                {session ? '新建对话' : '免费体验'} <ArrowRight size={16} />
              </button>
            </div>
          </div>
          <img
            className="hero-scene"
            src="/images/team.jpg"
            fetchPriority="high"
            width="1296"
            height="864"
            alt="蓝色星星机器人和四位电商同事在会议桌旁讨论商品"
          />
        </div>
      </section>
      <section className="site-wrap first-feature" id="workflow">
        <div>
          <h2>
            <small>01</small>
            {features[0][1]}
          </h2>
          <p>
            {features[0][2]}
            <br />
            {features[0][3]}
          </p>
        </div>
        <img
          src="/images/sop.jpg"
          alt="星星助理接过资料，把工作清单交给新同事"
          width="1296"
          height="864"
        />
      </section>
      <section className="site-wrap benefits">
        {features.slice(1).map(([name, t, desc], i) => (
          <article key={name}>
            <img width="1296" height="864" src={'/images/' + name + '.jpg'} loading="lazy" alt={t} />
            <h2>
              <small>0{i + 2}</small>
              {t}
            </h2>
            <p>{desc}</p>
          </article>
        ))}
      </section>
      <section id="privacy" className="pale">
        <div className="site-wrap privacy">
          <h2>数据由你掌握</h2>
          <p>
            选品计算和文案模板可以在本地运行。接入外部模型后，每次发送前都能检查请求内容和服务地址，再决定是否继续。
          </p>
        </div>
      </section>
      <section id="faq" className="site-wrap faqs">
        <h2>常见问题</h2>
        <div className="q-list">
          {faqs.slice(0, more ? faqs.length : 5).map(([q, a], idx) => (
            <div className="q" key={q}>
              <button
                aria-expanded={active === idx}
                aria-controls={'faq' + idx}
                onClick={() => setActive(idx === active ? -1 : idx)}
              >
                {q}
                {active === idx ? <Minus /> : <Plus />}
              </button>
              <div id={'faq' + idx} hidden={active !== idx}>
                <p>{a}</p>
              </div>
            </div>
          ))}
        </div>
        <button
          className="white-cta"
          onClick={() => {
            if (more) {
              go('/enterprise#faq')
              setActive(0)
            }
            setMore(!more)
          }}
        >
          {more ? '收起' : '查看更多'}
        </button>
      </section>
      <section className="pale">
        <div className="site-wrap closing">
          <div>
            <h2>创建你的团队工作台</h2>
            <p>从一份商品表开始，完成团队的第一次选品分析。</p>
          </div>
          <div className="welcome-card">
            <img src="/images/bot.png" alt="" loading="lazy" />
            <button
              className="black-cta"
              onClick={() => (session ? go('/app/agents') : go('/register'))}
            >
              {session ? '打开工作台' : '免费注册'}
              <ArrowRight size={17} />
            </button>
          </div>
        </div>
      </section>
    </>
  )
}
function Pricing() {
  const [people, set] = useState(5),
    [local, count] = useState(20),
    [models, request] = useState(2)
  const { go, enter, session } = useVira()
  return (
    <section className="pricing site-wrap">
      <h1>版本与费用</h1>
      <p>本地部署免订阅费。积分用于分配团队用量，第三方模型由服务商单独计费。</p>
      <div className="plans">
        {[
          [
            '体验空间',
            '无需账号，使用示例商品和虚构团队，试跑选品与内容工作。',
            '立即体验',
            '/app/agents',
          ],
          [
            '自建组织',
            '邀请成员，导入自己的数据，按部门共享资料和成果，管理用量。',
            '创建团队',
            '/register',
          ],
        ].map(([name, content, cta, path]) => (
          <article key={name}>
            <h2>{name}</h2>
            <h3>
              ¥0 <small>/ 软件订阅</small>
            </h3>
            <p>{content}</p>
            <button
              className="black-cta"
              onClick={() => (path === '/register' ? go(session ? '/app/account' : path) : enter(path))}
            >
              {session && path === '/register' ? '组织设置' : cta}
              <ArrowRight size={16} />
            </button>
          </article>
        ))}
      </div>
      <div className="budget-calc">
        <h2>团队积分估算</h2>
        <p>按每人每天预估的任务量，计算 30 天所需积分。</p>
        <div>
          {[
            ['团队人数', people, set, 100],
            ['本地任务数', local, count, 100],
            ['外部模型任务数', models, request, 50],
          ].map(([k, v, fn, max]) => (
            <Field key={k} label={k + ' · ' + v}>
              <input
                type="range"
                min={fn === set ? 1 : 0}
                max={max}
                value={v}
                onChange={(e) => fn(+e.target.value)}
              />
            </Field>
          ))}
          <strong>{number(people * (local + 5 * models) * 30)} 积分</strong>
        </div>
      </div>
    </section>
  )
}
export function Website({ path }) {
  return (
    <div className="website">
      <Header />
      <main>{path === '/pricing' ? <Pricing /> : <Intro />}</main>
      <Footer />
    </div>
  )
}
export function Login({ register }) {
  const { go, enter, act, opening, session } = useVira()
  return (
    <main className="login">
      <div className="login-header">
        <Brand />
        <button className="text-btn" onClick={() => go('/enterprise')}>
          返回首页
        </button>
      </div>
      <div className="login-box">
        <aside>
          <img src="/images/team.jpg" alt="团队与数字助理" />
        </aside>
        <section>
          <h1>{register ? '创建 ViraTeam 账号' : '欢迎回来'}</h1>
          <p>{register ? '创建新组织，或使用同事提供的邀请码。' : '登录当前部署的团队工作台。'}</p>
          {session?.demo && (
            <div className="notice">登录或注册后将离开当前体验空间，重要成果请先下载。</div>
          )}
          <ActionForm
            submit={async (data) => {
              await act(register ? 'register' : 'login', data)
              go('/app/agents')
            }}
            button={register ? '注册并进入' : '登录'}
          >
            <Field label="账号">
              <input
                name="account"
                autoComplete="username"
                required
                minLength={3}
                maxLength={48}
                placeholder="3–48 位字母、数字或 . _ - @"
              />
            </Field>
            <Field label="密码">
              <input
                name="password"
                autoComplete={register ? 'new-password' : 'current-password'}
                type="password"
                minLength={8}
                maxLength={128}
                required
                placeholder="至少 8 位"
              />
            </Field>
            {register && (
              <>
                <Field label="显示名称">
                  <input name="name" required maxLength={24} placeholder="你的名字" />
                </Field>
                <Field label="组织名称或邀请码" hint="加入已有组织时填写 VT- 开头的邀请码。">
                  <input name="organization" required maxLength={48} placeholder="例如 星屿出海" />
                </Field>
              </>
            )}
          </ActionForm>
          <div className="login-actions">
            <button onClick={() => go(register ? '/login' : '/register')}>
              {register ? '已有账号，登录' : '注册账号'}
            </button>
            <button disabled={opening} onClick={() => enter('/app/agents')}>
              直接体验 <ArrowRight size={15} />
            </button>
          </div>
        </section>
      </div>
    </main>
  )
}
