# Page Deploy 设计文档

> 单文件 HTML 上传 → 安全扫描 → 静态站点直接可访问
>
> 状态：设计草案（未实施）
> 最后更新：2026-10-15

---

## 1. 背景与目标

业务侧希望支持：用户上传单个 `.html` 文件，经过安全扫描后，系统把它部署到一个固定的 Web 服务目录下，生成一个可直接访问的 URL。

典型使用场景：
- 内部工具/活动页原型快速分享
- 用户自制单页作品展示
- 邮件模板/落地页预览
- 简单的 HTML 演示（类似 GitHub Pages 单文件模式）

### 设计目标

- 用户上传一个 `.html` 文件，等待扫描通过后得到一个可公开访问的 URL
- 恶意 HTML（XSS、钓鱼、挖矿、数据外发）不能危及主站 `portal.aihub.com` / `admin.aihub.com`
- 滥用（钓鱼、违法内容、刷流量、挖矿）可被限制与追溯
- 复用现有 artifact 上传、ClamAV、Garage 对象存储、认证与权限体系

### 非目标（本期不做）

- 多文件 zip 部署（Vite/React 工程化项目）
- 用户自定义域名绑定
- 服务端渲染 / 后端逻辑
- WebSocket、长连接
- 数据库访问（纯静态）
- 自定义子域（如 `zhangsan.xxx.com`）—— 全部走系统分配的随机子域

---

## 2. 总体架构

### 2.1 为什么必须用 wildcard 子域

XSS 要成立，恶意脚本必须跑在主站 origin 下。如果把用户 HTML 放在 `portal.aihub.com/pages/<id>.html`，HTML 内的 `<script>` 与主站同源，可读主站 Cookie、调主站 API、偷登录态。

因此必须为用户部署的页面单独开一个完全隔离的 origin：

```
                         ┌─────────────────────────────┐
                         │      用户浏览器             │
                         └──────────────┬──────────────┘
                                        │
              ┌─────────────────────────┼─────────────────────────┐
              │                         │                         │
              ▼                         ▼                         ▼
   portal.aihub.com          admin.aihub.com        deploy-<hash>.pages.aihub.com
   (主站门户)                (管理后台)               (用户上传的 HTML)
   ─────────────             ─────────────          ─────────────────────────
   HttpOnly Cookie            HttpOnly Cookie         不发任何 Cookie
   主站 API                  管理 API                 无 API，纯静态文件
   CSP: ...                  CSP: ...                CSP: script-src 'self'
                                                    connect-src 'self' (即空)
```

### 2.2 域名规划

| 域名 | 用途 | Cookie 作用域 |
|---|---|---|
| `portal.aihub.com` | 主站门户 | 精确到 `portal.aihub.com` |
| `admin.aihub.com` | 管理后台 | 精确到 `admin.aihub.com` |
| `api.aihub.com` | 后端 API | 精确到 `api.aihub.com` |
| `*.pages.aihub.com` | 用户部署的 HTML（wildcard） | **不设置任何 Cookie** |

> ⚠️ 现有 Cookie 配置如果写的是 `.aihub.com`（带前导点），必须改为精确到具体子域，否则 wildcard 子域会共享主站登录态，整套隔离失效。这是本功能落地前必须先核查的一项前置任务。

### 2.3 部署拓扑

```
用户浏览器
   │ HTTPS
   ▼
nginx (443, wildcard TLS 证书 *.pages.aihub.com)
   │
   ├─ server_name portal.aihub.com       → 反代到 web 容器
   ├─ server_name admin.aihub.com         → 反代到 admin-web 容器
   ├─ server_name api.aihub.com          → 反代到 api 容器
   └─ server_name ~^deploy-(?<id>...)\.pages\.aihub\.com$
         │
         ▼
      root /var/www/pages/<id>/index.html   ← 共享卷 / Garage 同步下来
```

存储层：**不要写容器本地固定目录**（容器重建会丢、多副本不同步）。写 Garage bucket `pages-deployments`，由 sidecar 或 nginx 直接反代到对应对象；或挂 named volume 由后端进程写入。

---

## 3. 上传与部署流程

```
[用户] POST /page-deploys (multipart: file)
   │
   ▼
[api 容器]
   1. 鉴权：必须登录（USER 角色即可，匿名禁止）
   2. 格式校验：
      - MIME 必须 text/html 或 .html 后缀
      - 大小 ≤ 1 MB（MVP）
      - 单文件，不接受 zip
   3. 文件名强制改名 index.html（不信用户给的文件名，防目录穿越）
   4. ClamAV 病毒扫描（复用现有 ClamAV 集成）
   5. HTML 静态分析（见第 4 节）
      ├─ 通过 → status=approved
      └─ 不通过 → status=rejected，返回具体原因
   6. 写入 Garage bucket pages-deployments/<deploy-id>/index.html
   7. 写 DB 记录 page_deploys
   8. 返回 { deployId, url: "https://deploy-<hash>.pages.aihub.com/" }
   │
   ▼
[用户浏览器] 访问 URL → nginx → 静态文件
```

生命周期：

| 状态 | 说明 |
|---|---|
| `pending_scan` | 已上传，ClamAV/静态分析排队中 |
| `approved` | 扫描通过，已对外可访问 |
| `rejected` | 扫描未通过，返回原因，不部署 |
| `taken_down` | 管理员下架 / 过期自动下架 / 用户主动删除 |

---

## 4. 安全模型与静态分析

> 关键认知：ClamAV 扫病毒，**扫不出** XSS、钓鱼页面、挖矿脚本、数据外发。必须额外做 HTML 静态分析。
>
> 另一个关键认知：这个场景里 HTML 本来就要跑 JS（用户写的网页当然有脚本），所以**不能禁脚本**，要做的是**限制脚本能外联到哪里、能做什么**。

### 4.1 运行时防线：Nginx 注入 CSP

不论上传的 HTML 写了什么 `<meta http-equiv="Content-Security-Policy">`，nginx 都通过响应头强制覆盖：

```http
Content-Security-Policy:
  default-src 'self';
  script-src 'self';
  style-src 'self' 'unsafe-inline';
  img-src 'self' data: https:;
  font-src 'self' data:;
  connect-src 'self';
  frame-src 'none';
  object-src 'none';
  base-uri 'none';
  form-action 'none';
  navigate-to 'self';
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
Permissions-Policy: geolocation=(), microphone=(), camera=(), payment=(), usb=()
Cross-Origin-Opener-Policy: same-origin
```

含义：
- `script-src 'self'`：页面只能跑自己这一个 HTML 里的 inline script（因为没有别的静态资源），不能外链 CDN 脚本
- `connect-src 'self'`：不能 `fetch` / `XMLHttpRequest` / `WebSocket` / `sendBeacon` 到任何外部域名
- `frame-src 'none'`：不能 iframe 嵌套任何站
- `form-action 'none'`：表单不能提交到任何地方
- `navigate-to 'self'`：不能把当前页面导航走（钓鱼跳转）
- 不发 Cookie：即使脚本写 `document.cookie`，下次访问也读不回来（因为响应头不 Set-Cookie，且浏览器端这个 origin 下本来就没有主站 Cookie）

### 4.2 上传时防线：静态分析器

`html-static-analyzer.service.ts` 用 jsdom 解析 HTML，检测以下规则（任一命中即拒绝）：

| 类别 | 检测项 | 处理 |
|---|---|---|
| 外联脚本 | `<script src="http://...">` 指向外部域名 | 拒绝（CSP 本来也会拦，提前报给用户） |
| 危险 API | `fetch(` / `XMLHttpRequest` / `navigator.sendBeacon` / `WebSocket(` 调用的 URL 不在白名单 | 拒绝 |
| 动态脚本 | `eval(` / `new Function(` / `setTimeout("字符串")` / `setInterval("字符串")` | 拒绝 |
| 模块加载 | `<script type="module">` 带外部 src、`import(` 动态导入外部 URL | 拒绝 |
| 表单外发 | `<form action="http://...">` | 拒绝 |
| iframe | 任何 `<iframe>` | 拒绝 |
| 顶部导航 | `<meta http-equiv="refresh">` 跳转外部 URL | 拒绝 |
| 钓鱼特征 | HTML 文本里出现"登录"、"password"、"账号"、"verify"、"验证码" 等关键词且伴随 `<form>` | 人工审核标记（初期自动拒绝） |
| 挖矿特征 | 出现 `coinhive` / `cryptonight` / `webassembly.instantiate` + 大段 base64 | 拒绝 |
| 数据外发 | 出现 `navigator.sendBeacon("http` 模式 | 拒绝 |
| 敏感 API | `document.cookie =` 写 Cookie（配合 CSP 双保险） | 警告，不拒绝（CSP 会挡） |
| 超大内联脚本 | 内联 `<script>` > 200 KB | 拒绝 |

> 初期策略：**宁可误杀，不可放过**。误杀的用户会反馈，再迭代规则；放过一个钓鱼就是事故。

### 4.3 病毒与恶意文件

- ClamAV 扫描（复用现有 `clamav.service.ts`）
- 文件魔数校验：必须真的是 HTML（`<!DOCTYPE html` 或 `<html`），不能是改后缀的 exe/script
- 禁止 `.svg`（SVG 可内嵌 script，本功能只收 `.html`）

---

## 5. Nginx 配置示例

```nginx
server {
    listen 443 ssl http2;
    server_name ~^deploy-(?<deploy_id>[a-z0-9]{8,64})\.pages\.aihub\.com$;

    # wildcard 证书
    ssl_certificate     /etc/letsencrypt/live/pages.aihub.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/pages.aihub.com/privkey.pem;

    # 从 Garage 或共享卷映射
    root /var/www/pages/$deploy_id;
    index index.html;

    # 强制安全头
    add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; navigate-to 'self'" always;
    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy no-referrer always;
    add_header Permissions-Policy "geolocation=(), microphone=(), camera=(), payment=(), usb=()" always;
    add_header Cross-Origin-Opener-Policy same-origin always;

    # 绝不向下游发主站 Cookie
    proxy_hide_header Set-Cookie;

    location = / {
        try_files /index.html =404;
    }
    location / {
        try_files $uri $uri/ =404;
    }

    # 限流（每 IP 每部署）
    limit_req zone=pages_deploy burst=20 nodelay;

    # 日志（不记 Cookie，不记 query 里可能的敏感信息）
    access_log /var/log/nginx/pages_access.log;
}
```

---

## 6. 数据库 Schema

新表 `page_deploys`：

```sql
CREATE TABLE page_deploys (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES users(id),
  artifact_id         UUID NOT NULL REFERENCES artifacts(id),  -- 复用现有 artifact 体系
  subdomain_hash      VARCHAR(64) NOT NULL UNIQUE,             -- deploy-<hash>，不连续、不可预测
  status              VARCHAR(20) NOT NULL DEFAULT 'pending_scan',
                      -- pending_scan | approved | rejected | taken_down
  reject_reason       TEXT,
  size_bytes          INTEGER NOT NULL,
  mime_type           VARCHAR(100) NOT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_accessed_at    TIMESTAMPTZ,
  access_count        BIGINT NOT NULL DEFAULT 0,
  report_count        INTEGER NOT NULL DEFAULT 0,
  taken_down_at       TIMESTAMPTZ,
  taken_down_reason   TEXT
);

CREATE INDEX idx_page_deploys_user ON page_deploys(user_id);
CREATE INDEX idx_page_deploys_status ON page_deploys(status) WHERE status = 'approved';
CREATE INDEX idx_page_deploys_last_access ON page_deploys(last_accessed_at);
```

`subdomain_hash` 生成：`sha256(deploy_id + secret_salt).slice(0,16)`，不可枚举、不可猜。

---

## 7. API 设计

| Method | Path | 权限 | 说明 |
|---|---|---|---|
| POST | `/page-deploys` | 登录用户 | 上传 HTML，multipart，字段 `file` |
| GET | `/page-deploys/mine` | 登录用户 | 列出自己的部署 |
| GET | `/page-deploys/:id` | 登录用户（owner 或 admin） | 详情 |
| DELETE | `/page-deploys/:id` | 登录用户（owner 或 admin） | 下架自己的部署 |
| POST | `/page-deploys/:id/report` | 登录用户 | 举报滥用 |
| GET | `/admin/page-deploys` | `SECURITY_READ` | 管理后台列表 |
| POST | `/admin/page-deploys/:id/takedown` | `SECURITY_WRITE` | 管理员强制下架 |

`POST /page-deploys` 响应：

```json
{
  "deployId": "b7f3...",
  "url": "https://deploy-a8f3k2p9.pages.aihub.com/",
  "status": "approved",
  "rejectReason": null
}
```

---

## 8. 业务层防护

### 8.1 官方横幅（必须）

所有部署页面顶部注入一条不可移除的横幅（通过 nginx sub_filter 或后端在 HTML `</body>` 前注入）：

> ⚠️ 此页面由用户上传，非 AI-HUB 官方内容。请勿在此页面输入账号密码或任何敏感信息。 [举报滥用]

横幅样式：固定在顶部，浅黄底，高对比度，z-index 最高。这是防钓鱼的关键 UX 层。

### 8.2 配额

| 项 | MVP 值 |
|---|---|
| 每用户最大部署数 | 5 |
| 单文件大小 | 1 MB |
| 每部署月流量 | 1 GB |
| 并发请求 | 20 req/s（nginx limit_req） |

### 8.3 过期与清理

- 90 天无访问自动 `taken_down`
- 用户删除后立即从 Garage 删除
- 被举报且管理员确认违规后永久下架，记录原因

### 8.4 审核流程

- **MVP 阶段（前 50 个部署）**：自动扫描通过后不立即上线，status=`pending_review`，管理员人工审核后才转 `approved`
- 稳定后切换为自动上线 + 事后举报下架模式

### 8.5 禁自定义域名

初期不支持用户绑定自己的域名。否则钓鱼者绑 `aihub-login.xxx.com` 直接穿。

---

## 9. 监控与运维

| 指标 | 说明 |
|---|---|
| `pages_deploy_uploads_total{status}` | 上传计数（approved/rejected/taken_down） |
| `pages_deploy_access_total{subdomain}` | 访问计数 |
| `pages_deploy_bandwidth_bytes{subdomain}` | 带宽（超配额告警） |
| `pages_deploy_reports_total` | 举报计数（>5 自动挂起待审） |
| ClamAV 命中数 | 复用现有指标 |

日志：nginx access log 只记 IP、UA、路径、状态码，不记 Cookie、不记 query string 里可能的敏感信息。

---

## 10. 落地路线图

| 阶段 | 内容 | 预估 |
|---|---|---|
| P0 前置核查 | 确认现有 Cookie 作用域是精确到子域而非 `.aihub.com`；配置 wildcard DNS 与证书 | 0.5 人日 |
| P1 MVP | DB 表 + 上传端点 + ClamAV 接入 + Nginx server block + 管理后台列表 | 3 人日 |
| P2 静态分析器 | jsdom 解析 + 第 4.2 节规则 + 误报白名单 | 3 人日 |
| P3 UX 与运营 | 官方横幅注入 + 举报按钮 + 配额 + 过期清理 | 2 人日 |
| P4 灰度 | 管理员/内部用户先跑 2 周，人工审核 | 2 周观察期 |
| P5 开放 | 切换为自动上线 + 事后举报下架 | - |

---

## 11. 安全 Checklist（上线前逐项打勾）

- [ ] Cookie 作用域精确到 `portal.` / `admin.` / `api.`，**不**写 `.aihub.com`
- [ ] `*.pages.aihub.com` wildcard DNS 已解析
- [ ] wildcard TLS 证书已签发并配置到 nginx
- [ ] Nginx CSP 响应头已验证（用 browser devtools 看实际响应头）
- [ ] Nginx `proxy_hide_header Set-Cookie` 已配置
- [ ] 上传端点要求登录，匿名 401
- [ ] 文件大小限制 1 MB
- [ ] 文件名强制 `index.html`，拒绝路径穿越字符
- [ ] ClamAV 扫描接入
- [ ] HTML 静态分析器上线（至少覆盖第 4.2 节标"拒绝"的项）
- [ ] 官方横幅已注入
- [ ] 每用户配额 5 个部署
- [ ] 举报端点已上线
- [ ] 管理员下架端点已上线
- [ ] `last_accessed_at` 自动更新（nginx 或后端埋点）
- [ ] 90 天过期 job 已配
- [ ] 限流 `limit_req zone=pages_deploy` 已生效
- [ ] Prometheus 指标已接
- [ ] 不支持自定义域名（代码层硬编码）
- [ ] 前 50 个部署强制人工审核

---

## 12. 常见反对意见的回应

**Q：用户 HTML 里需要外链图片/CSS，怎么办？**
A：`img-src` 已允许 `https:`（图片可以外链 CDN），CSS 用 inline `<style>`（CSP `style-src 'unsafe-inline'` 已放开）。需要外链 JS 的场景本功能不支持，引导用户把 JS 内联到 HTML 里。

**Q：用户要做 SPA（多路由）怎么办？**
A：本功能只支持单文件 HTML。多文件工程化项目走另一条管线（未来做 zip 部署时再考虑）。

**Q：能不能让用户用自己的子域，比如 `zhangsan.pages.aihub.com`？**
A：不建议。不可预测的 `deploy-<hash>` 已经够用；用户名子域会让钓鱼页面更容易被信任（"看起来像官方用户空间"）。

**Q：扫描规则误杀了用户合法页面怎么办？**
A：返回明确的 `rejectReason`（"检测到外联脚本，已在运行时 CSP 拦截；请把脚本内联"），让用户能自助修复。初期误报由人工审核兜底。

---

## 13. 参考

- GitHub Pages 安全模型：用户站点在独立 `github.io` 域
- Cloudflare Pages / Vercel Preview Deployments：每部署独立子域
- OWASP HTML5 Security Cheat Sheet：CSP 各指令含义
- 本项目现有组件：`artifact-upload.controller.ts`、`clamav.service.ts`、`packages/storage` (Garage)、`packages/database` (Kysely)
