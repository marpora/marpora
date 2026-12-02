# 账户登录与课堂记录上云：设计草案

状态：已确认（2026-12-02）。M1 已部署到 `api.marpora.com`，见 [cloud/README.md](../cloud/README.md)。范围：阶段 2 的第一部分，先给自己用。

## 目标与边界

做：

- 老师在桌面应用里用**邮箱验证码**登录，不设密码。
- 结束实时课堂时，记录照旧写到文稿旁边；如果已登录，再自动上传一份到云端，按课程归类。
- 换一台电脑登录，也能看到历次课堂。

不做（以后再说）：学生账号（学生仍然匿名）、文稿同步（R2）、配额、收费、浏览器版登录、多人共享课程。

原则：

- **本地文件仍是原件。** `.marpora/sessions/*.json` 照写；云端只是副本，上传失败不影响上课。
- **不登录一切照旧。** 编辑、演示、实时课堂都不需要账号。
- **只存必要的东西，并且可以删除。** 单条记录和整个账号都能立即删除。

这会改变 [product-direction.md](product-direction.md) 里"不预先建设数据库和账号体系"的说法；设计确认后一并更新。

## 整体结构

```
桌面应用 ── HTTPS：登录、上传、查看 ──▶ api.marpora.com   新 Worker + D1
                                              └─ 发验证码 ──▶ Resend API
桌面应用 ── WebSocket：上课互动 ──────▶ live.marpora.com  Durable Object，不改
```

- 新 Worker `marpora-cloud`，代码放在 `cloud/`，与 `live/` 并列，同样使用 `cf` + Vite 插件部署、Miniflare 测试。
- 数据库：D1，名为 `marpora`。
- 发信：[Resend](https://resend.com) 的 REST API（`POST https://api.resend.com/emails`，用普通 `fetch`，不引入 SDK）。API key 存为 Worker secret `RESEND_API_KEY`。发件人 `login@marpora.com`。
- `live` 服务保持匿名、不改。上传由桌面端在拿到记录后完成，两个服务互不依赖：云端出问题不影响上课，上课服务也拿不到老师身份。

## 登录流程

1. 用户输入邮箱；第一次使用时另填邀请码。
2. `POST /v1/auth/code {email, invite?}`：
   - 邮箱已注册，或邀请码有效：生成 6 位数字验证码，存它的 HMAC，10 分钟内有效，然后发邮件。
   - 否则不发。
   - 两种情况都返回同样的 `202`，不暴露某个邮箱是否注册过。界面提示："如果这个邮箱可以登录，几分钟内会收到验证码；第一次使用请填写邀请码。"
3. `POST /v1/auth/verify {email, code, device}`：验证通过后，第一次登录会创建用户并消耗一次邀请码，然后返回 token。同一个验证码最多试 5 次，之后作废。
4. 桌面端把 token 存进系统钥匙串：macOS Keychain、Windows 凭据管理器、Linux Secret Service（用 Rust 的 `keyring` crate）。token 不写进 localStorage 或普通文件。之后的请求都带 `Authorization: Bearer <token>`。
5. Token 是 32 字节随机数，服务端只存它的 SHA-256。90 天没用就过期，每次使用自动续期。"退出登录"会作废当前 token；设置里能看到已登录的设备并逐个撤销。

验证码邮件同时有纯文本和 HTML 版本，主题是"Marpora 登录验证码：123456"，写明有效期，以及"如果不是你本人操作，忽略即可"。邮件里**不放链接**：用户不用习惯"点邮件里的链接登录"，桌面应用也不需要处理浏览器回调。

### 防滥用

| 措施 | 实现 |
| --- | --- |
| 注册需要邀请码 | 外人不能拿这个接口给任意邮箱发信 |
| 同一邮箱 10 分钟内最多发 3 次码、每天 10 次 | D1 计数，精确 |
| 同一 IP 每分钟 10 次请求 | Rate Limiting 绑定（近似计数，各地机房分别计） |
| 验证码试错 5 次作废 | 存在验证码那一行里 |
| 验证码只存带密钥的 HMAC | 密钥 `CODE_SECRET` 是 Worker secret；数据库泄露也无法离线穷举 6 位码 |

邀请码由你用脚本生成（`npm --prefix cloud run invite -- --uses 1 --note "Alice"`）。数据库只存邀请码的哈希，明文只显示一次。

### 发信服务：Resend 免费套餐

为什么选 Resend 而不是 Cloudflare Email Service：Cloudflare 的免费套餐只能发给"已验证的收件地址"，要发给其他老师必须升级 Workers Paid（每月 $5），而且它目前还是 Beta。Resend 的免费套餐可以发给任意地址、已是正式服务，额度对登录验证码足够。

- **额度：** 每月 3,000 封，**每天 100 封**（按 UTC 自然日计）。每个收件人算一封。验证码只在登录时发，几十位老师也用不完。
- **额度按 Resend 账号共享。** 如果与其他项目（例如 moonly.us）共用一个账号，就共用这份额度；那边发信量大的话，给 Marpora 单独开一个账号。
- **超额直接报错，不排队重试**（HTTP 429，`daily_quota_exceeded` / `monthly_quota_exceeded`）。服务端把它转成"暂时无法发送验证码，请稍后再试"，不作废已发出的验证码。
- **API 限速：** 每个账号每秒 10 个请求，所有套餐相同。我们自己的限流远低于这个数。
- **重试安全：** 请求带 `Idempotency-Key`（24 小时内有效），网络抖动时重发同一封不会让用户收到两封。
- **域名：** 在 Resend 里添加 `marpora.com`，按它给出的 SPF/DKIM 记录在 Cloudflare DNS 里添加（放在 `send.marpora.com` 这类子域名下）。marpora.com 现在没有任何邮件记录，不会冲突，也不影响网站。建议同时加一条宽松的 DMARC（`p=none`），稳定后再收紧。
- **数据：** 老师邮箱和验证码邮件会经过 Resend，Resend 保留发送日志 30 天。邮件里只有验证码，没有课堂内容。
- **以后要换：** 发信封装成一个 `sendLoginCode(email, code)` 函数，换回 Cloudflare 或其他服务只改这一处。付费版 Pro 是每月 $20、5 万封、无每日上限，等真的需要再说。

依据（2026-12-02 查阅）：[Resend 定价](https://resend.com/pricing)、[额度与限制](https://resend.com/docs/knowledge-base/account-quotas-and-limits)、[发信接口](https://resend.com/docs/api-reference/emails/send-email)、[Cloudflare Email Service 限制](https://developers.cloudflare.com/email-service/platform/limits/)。

## 课堂记录上云

### 课程归属：一个文件夹对应一门课

- 文稿所在目录的 `.marpora/course.json` 记录 `{ "course": "c-…", "name": "CS 461" }`。
- 某个目录第一次上传时问一次："这个文件夹里的课堂记录归到哪门课？"可以选已有课程或新建，默认名称用文件夹名。之后自动归类。
- `course.json` 里只有课程 ID 和名称，没有凭据，可以跟文稿一起放进 git。

### 上传

- 结束课堂：照旧写本地文件；如果已登录，再在后台调用 `PUT /v1/records/<recordId>`。
- `recordId` 由客户端生成，即 `<加入码>-<开始时间>`（例如 `8ME388-20261202-051835Z`），所以重复上传不会产生重复记录。
- 上传失败的记录进入待上传队列。队列存在应用数据目录，只记本地文件路径；下次启动或登录后重试。队列丢了也只是没上传，原件还在本地。
- 结果显示在现有提示里："课堂记录已保存到 …，已同步到云端"或"……，稍后同步"。
- "上传此文件夹已有的记录"：把以前的记录（比如今天彩排的 `Lecture-20261202-051835Z.json`）补传上去。
- 单条记录上限 1 MB。D1 单行上限是 2 MB；40 人、10 道题的记录大约几十 KB。记录作为绑定参数写入，不拼进 SQL（单条 SQL 上限 100 KB）。

### 查看

首版做在桌面端：一个"课堂历史"面板，按课程列出每次课堂（日期、文稿、人数、题数、"没听懂"次数）。点开能看每道题的作答分布、正确率和"我不会"比例、每页被指出"最没听懂"的次数与"这里没听懂"按钮次数，也可以下载 JSON。网页版以后再说。

## 数据模型（D1）

```sql
CREATE TABLE users (
  id TEXT PRIMARY KEY,                 -- u-<随机>
  email TEXT NOT NULL UNIQUE,          -- 小写、去空格
  created_at TEXT NOT NULL,
  last_seen_at TEXT,
  invite_id TEXT
);
CREATE TABLE invites (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  note TEXT,
  max_uses INTEGER NOT NULL DEFAULT 1,
  uses INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE login_codes (             -- 每个邮箱只保留最新一个码
  email TEXT PRIMARY KEY,
  code_hmac TEXT NOT NULL,
  invite_id TEXT,                      -- 首次注册时随码一起记下
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE code_sends (              -- 发码计数，定时清理 24 小时前的行
  email TEXT NOT NULL,
  sent_at TEXT NOT NULL
);
CREATE TABLE tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  device TEXT NOT NULL,                -- 例如 "MacBook Pro · Marpora 0.7"
  created_at TEXT NOT NULL,
  last_used_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE courses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  archived_at TEXT
);
CREATE TABLE records (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,                    -- <code>-<stamp>
  course_id TEXT REFERENCES courses(id) ON DELETE SET NULL,
  deck_file TEXT, deck_sha256 TEXT, title TEXT,
  started_at TEXT NOT NULL, ended_at TEXT NOT NULL,
  participants INTEGER NOT NULL, polls INTEGER NOT NULL, signals INTEGER NOT NULL,
  body TEXT NOT NULL,                  -- 完整记录 JSON（version 1 或 2）
  uploaded_at TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
);
```

列表页只读摘要列，不读 `body`，以节省 D1 读取行数。免费额度是每天 500 万行读、10 万行写，个人使用远用不完。

## API

所有接口都在 `https://api.marpora.com/v1`。除 `auth/code` 和 `auth/verify` 外都需要 Bearer token。

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| POST | `/auth/code` | 发验证码（`{email, invite?}`），总是返回 202 |
| POST | `/auth/verify` | 换取 token（`{email, code, device}`） |
| POST | `/auth/logout` | 作废当前 token |
| GET | `/me` | 邮箱、注册时间、已登录设备 |
| DELETE | `/me/devices/:id` | 撤销某个设备 |
| DELETE | `/me` | 删除账号及全部数据（需要再输一次验证码） |
| GET / POST | `/courses` | 列出、新建课程 |
| PATCH | `/courses/:id` | 改名、归档 |
| PUT | `/records/:id` | 上传或覆盖一条记录（`{course, record}`） |
| GET | `/records?course=…` | 记录摘要列表 |
| GET | `/records/:id` | 完整记录 |
| DELETE | `/records/:id` | 删除一条记录 |

CORS 只放行桌面应用的来源（`tauri://localhost`、`http://tauri.localhost`），开发时另外放行 `http://127.0.0.1:1420`。

## 桌面端改动

- 偏好设置里加"账户"一栏：登录、当前邮箱、已登录设备、退出、删除账号。
- Rust 命令：`account_token_get/set/delete`（钥匙串），`read_course_link/write_course_link`（读写 `.marpora/course.json`，沿用 `sessions.rs` 的路径和符号链接检查）。
- `tauri.conf.json` 的 CSP：`connect-src` 加 `https://api.marpora.com`。
- 结束课堂后的上传、待上传队列、"课堂历史"面板。
- 浏览器版首版不提供登录：浏览器里长期保存 token 的风险更高，等有需要再做。

## 隐私

- **存：** 老师邮箱、课程名、登录设备名、课堂记录。记录里学生只有 `p1`、`p2` 这样的别名，但包含题目文字和每页标题。
- **不存：** IP 地址（只在内存里用于限流）、任何学生身份信息、文稿正文。
- **删除：** 删账号会立即删除所有数据；删单条记录也会立即删除，云端不保留备份副本。
- 云端记录默认一直保留，直到你删除。

## 实施步骤

1. **M1 云端服务：** `cloud/` Worker、D1 schema 与迁移、登录接口、发信、限流，Miniflare 测试覆盖登录、防滥用、删除。部署到 `api.marpora.com`，用 curl 走一遍登录。
2. **M2 桌面登录：** 账户设置、验证码输入、钥匙串存取、退出与撤销设备。
3. **M3 记录上传：** 课程绑定、结束课堂自动上传、待上传队列、补传已有记录。端到端测试：本地服务 + 编辑器 + 学生页面，结束后在云端查得到。
4. **M4 课堂历史：** 列表与单次详情。从工具栏云朵菜单打开；按课程列出记录（日期、文稿、人数、题数、没听懂次数），详情显示每题作答分布、正确率与"我不会"比例、各页反馈，可下载 JSON 或删除单条记录。端到端测试（`npm run test:live`）用真实的实时课堂服务出一份记录，上传到本地云端，再在历史面板里读回。

每一步都可以单独提交、单独用起来。

## 已确认的决定

1. 发件地址用 `login@marpora.com`。
2. 在 Resend 里接入 marpora.com 域名发信。
3. 一个文件夹对应一门课。
4. Token 90 天没用就过期。
5. 云端记录永久保留，直到老师删除。
