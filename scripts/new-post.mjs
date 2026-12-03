/**
 * new-post —— 交互式新建文章草稿。
 *
 * 用法：pnpm new post 文章名
 *
 * 流程：
 *   1. 校验标题与文件名（content/posts/<标题>.md 已存在则拒绝，不覆盖）
 *   2. 交互式选择分类（列出现有分类，可输编号或直接输入新名称）、可选输入标签
 *   3. 生成 frontmatter：abbrlink 预先用与 scripts/abbrlink.mjs 完全一致的
 *      crc32(`${title}|${date}`) 规则算出并固化，构建时 abbrlink.mjs 命中
 *      「已有 abbrlink 不重算」分支，两者不会打架
 *   4. description / cover 留空占位，写正文前手动填写
 *
 * 只读扫描 content/posts 下的分类与标题，不写其他任何文件。
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'

const ROOT = resolve(process.cwd())
const POSTS_DIR = join(ROOT, 'content', 'posts')

const RESET = '[0m'
const BOLD = '[1m'
const GREEN = '[32m'
const YELLOW = '[33m'
const RED = '[31m'
const DIM = '[2m'

function fail(message) {
  console.error(`${RED}✗ ${message}${RESET}`)
  process.exit(1)
}

/* ---------- 参数：new-post.mjs post <标题> ---------- */
const args = process.argv.slice(2)
if (args[0] !== 'post') {
  fail(`未知命令「${args[0] ?? '(空)'}」，用法：pnpm new post 文章名`)
}
const title = args[1]?.trim()
if (!title) fail('缺少文章名，用法：pnpm new post 文章名')
if (args.length > 2) {
  console.warn(`${YELLOW}⚠ 文章名含空格请用引号包住，多余参数已忽略：${args.slice(2).join(' ')}${RESET}`)
}

// Windows 文件名禁用字符替换为空格再压平，结果为空就没有可用的文件名
const safeName = title.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim()
if (!safeName) fail('文章名过滤非法字符后为空，无法用作文件名')

const targetPath = join(POSTS_DIR, `${safeName}.md`)
if (existsSync(targetPath)) fail(`文件已存在：content/posts/${safeName}.md（不会覆盖已有文章）`)

/* ---------- 扫描现有文章的分类与标题（轻量正则，不引 YAML 依赖） ---------- */
function scanPosts() {
  const categories = []
  const titles = new Set()
  const seenCat = new Set()
  for (const file of readdirSync(POSTS_DIR).filter((f) => f.endsWith('.md'))) {
    const text = readFileSync(join(POSTS_DIR, file), 'utf8')
    const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)
    if (!fm) continue
    const cat = fm[1].match(/^category:[ \t]*(.+)$/m)?.[1]?.trim()
    if (cat && !seenCat.has(cat)) {
      seenCat.add(cat)
      categories.push(cat)
    }
    const t = fm[1].match(/^title:[ \t]*(.+)$/m)?.[1]?.trim().replace(/^['"]|['"]$/g, '')
    if (t) titles.add(t)
  }
  return { categories, titles }
}

const { categories, titles } = scanPosts()
if (titles.has(title)) {
  console.warn(`${YELLOW}⚠ 已有同名标题的文章，继续创建会产生两篇同标题文章（abbrlink 按 title|date 计算，不会冲突）${RESET}`)
}

/* ---------- crc32（与 scripts/abbrlink.mjs 同一份算法，保持号段一致） ---------- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function crc32Hex(str) {
  let c = 0xffffffff
  for (let i = 0; i < str.length; i++) c = CRC_TABLE[(c ^ str.charCodeAt(i)) & 0xff] ^ (c >>> 8)
  return ((c ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0')
}

/** 本地时区的 YYYY-MM-DD；不用 toISOString（UTC）避免深夜建站日期提前一天 */
function todayLocal() {
  const d = new Date()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

const date = todayLocal()
// 不做加盐防碰撞：title|date 在单作者场景下几乎必然唯一；
// 万一撞号，scripts/abbrlink.mjs 的冲突检测会在构建时报出，届时手动改一位即可
const abbrlink = crc32Hex(`${title}|${date}`)

/* ---------- 交互：分类 + 标签 ---------- */
/*
 * 为什么用 readline 的异步迭代器而不是 rl.question：
 * 管道输入（echo … | pnpm new）时所有行会一次性到达，rl.question 只在调用时
 * 才挂监听器，提前到达的行会被丢弃；异步迭代器内部有行队列，两种输入都可靠。
 */
const rl = createInterface({ input: process.stdin })
const lines = rl[Symbol.asyncIterator]()
async function ask(prompt) {
  process.stdout.write(prompt)
  const { value, done } = await lines.next()
  // stdin 提前结束（管道行数不够）时按空输入处理，走默认值
  return done ? '' : (value ?? '')
}

console.log(`\n${BOLD}新建文章${RESET}  ${DIM}content/posts/${safeName}.md${RESET}`)
console.log(`${DIM}标题：${title}    日期：${date}    abbrlink：${abbrlink}${RESET}\n`)

categories.forEach((c, i) => console.log(`  ${DIM}${i + 1})${RESET} ${c}`))
const catAnswer = await ask(`选择分类（编号或新名称，默认 1）：`)
let category = '随笔'
const catTrimmed = catAnswer.trim()
if (catTrimmed) {
  const idx = Number.parseInt(catTrimmed, 10)
  category = Number.isInteger(idx) && idx >= 1 && idx <= categories.length
    ? categories[idx - 1]
    : catTrimmed
}

const tagAnswer = await ask('标签（逗号或空格分隔，可留空）：')
// 优先按逗号切（允许「nuxt, vue」这种带空格的写法），没有逗号退而按空白切
const tags = tagAnswer
  .split(tagAnswer.includes(',') || tagAnswer.includes('，') ? /[,，]/ : /\s+/)
  .map((t) => t.trim())
  .filter(Boolean)

rl.close()

/* ---------- 写文件 ---------- */
// description / cover 留空占位；pinned / featured 默认 false，与 content.config.ts 的 schema 对齐
const fm = [
  '---',
  `title: ${title}`,
  'description: ',
  `date: ${date}`,
  `abbrlink: ${abbrlink}`,
  `category: ${category}`,
  `tags: [${tags.join(', ')}]`,
  'cover: ',
  'pinned: false',
  'featured: false',
  // 留空占位：ai:summary 补缺模式按「无值即生成」处理，跑 `pnpm ai:summary` 就会回填；
  // 手写任意内容则视为自定义摘要，不再被覆盖。占位本身不改变任何行为，只提示字段存在。
  'aisummary: ',
  '---',
  '',
  '',
].join('\n')

writeFileSync(targetPath, fm, 'utf8')

console.log(`\n${GREEN}✓ 已创建 content/posts/${safeName}.md${RESET}`)
console.log(`${DIM}接下来：填写 description（必填，影响列表与 SEO）与 cover（可选，首页轮播需要），然后开始写正文。${RESET}`)
console.log(`${DIM}提示：写完正文后跑 pnpm ai:summary 可自动回填 AI 摘要；不想立即发布可补一行 draft: true。${RESET}`)
