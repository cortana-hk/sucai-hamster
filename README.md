# 素材仓鼠 · GitHub Pages 多语言网页版

纯静态网页版「素材仓鼠」，托管在 GitHub Pages 上即可免服务器、免备案上线。默认英文界面，并根据浏览器语言自动匹配简体中文、繁體中文、Русский、日本語、Español。

## 一、多语言与页面结构

- `/`（根目录）：默认英文首页（品牌名：Media Hamster）
- `/zh-hans/`：简体中文（品牌名：素材仓鼠）
- `/zh-hant/`：繁體中文（品牌名：素材倉鼠）
- `/ru/`：俄语（品牌名：Хомяк Сборщик）
- `/ja/`：日语（品牌名：素材ハムスター）
- `/es/`：西班牙语（品牌名：Hámster Multimedia）

特性：
- **浏览器语言自动匹配**：根目录加载 `lang-redirect.js`，按浏览器首选语言列表依次匹配支持的语言，不支持的语言回退到英文；用户在顶部手动切换语言后会记住选择（`localStorage.preferred_lang`），下次访问直接进入该语言。
- **母语化文案**：6 种语言均采用符合当地表达习惯的文案，而非逐字直译。
- **SEO 友好**：每种语言都是独立的静态 HTML，包含正确的 `<html lang>`、`canonical` 与 `hreflang` 标签，并自动生成 `sitemap.xml` 和 `robots.txt`。

### 修改文案或站点域名

1. 文案位于 `web/src/locales/*.js`，6 个文件的字段一一对应（含 `brandName`）。
2. 修改后运行构建命令即可重新生成全部静态页面：
   ```bash
   cd web
   # Windows CMD:
   set SITE_URL=https://hamster.maxshare.co.uk && npm run build
   # macOS / Linux:
   SITE_URL=https://hamster.maxshare.co.uk npm run build
   ```

## 二、接入 Google AdSense（已预留框架）

1. 在 [Google AdSense](https://www.google.com/adsense/) 注册并通过网站审核，获取 `ca-pub-` 开头的发布商 ID。
2. 在 AdSense 后台「广告 → 按广告单元」创建 2 个展示广告单元（如顶部横幅、底部横幅），获得广告位 ID。
3. 打开 `web/config.js` 填入信息：
   ```js
   export const ADSENSE = {
     client: 'ca-pub-你的16位ID',
     slots: {
       top: '顶部广告位ID',
       bottom: '底部广告位ID'
     }
   };
   ```
4. 重新运行 `npm run build`。构建脚本会自动更新全站 `<meta name="google-adsense-account">` 标签和根目录的 `ads.txt` 授权文件；未填写 ID 时，页面不会加载任何广告脚本或空白占位。

## 三、部署免费 Cloudflare Worker（解析通道）

> 注意：公共免费跨域代理（如 corsproxy.io、allorigins）目前大多已改为付费或停止服务，因此建议部署自己的 Cloudflare Worker（每天 10 万次请求免费额度，无需信用卡）。

### 1. 创建 Worker
1. 登录 [Cloudflare 控制台](https://dash.cloudflare.com/)，左侧进入 **Workers & Pages** → 点击 **Create application** → **Create Worker**。
2. 名称填 `hamster-api`，点击右下角 **Deploy** 完成首次部署。

### 2. 粘贴代码
1. 点击 **Edit code**（或「编辑代码」），打开在线编辑器。
2. 用本仓库 **`worker/index.js`** 的全部内容替换默认代码，点击右上角 **Deploy** 保存部署。

### 3. 绑定自定义域名（推荐，国内访问更稳）
因为你的域名 `maxshare.co.uk` 已在 Cloudflare，无需使用不稳定的 `*.workers.dev` 域名：
1. 在 Worker 管理页进入 **Settings → Domains & Routes** → **Add → Custom Domain**。
2. 输入 **`hamster-api.maxshare.co.uk`** 并确认，Cloudflare 会自动添加 DNS 记录并签发 HTTPS 证书（约 1 分钟）。

### 4. 全站默认解析通道
公共免费代理（corsproxy.io、allorigins 等）已停止免费服务并从界面移除。`web/config.js` 中已固定使用专属 Worker：
```js
export const WORKER_URL = 'https://hamster-api.maxshare.co.uk';
```

### 5.（可选）配置小红书 Cookie
若部分笔记需登录态才能看评论，可在 Worker 的 **Settings → Variables and Secrets** 中添加类型为 Secret 的变量 `XHS_COOKIE`。

## 四、本地预览与测试

```bash
python -m http.server 8080 -d web
# 打开 http://127.0.0.1:8080
```

单元测试位于 `server/test/`（含浏览器解析器、Worker 接口、语言自动跳转与 6 语言一致性校验），在 `server/` 目录运行 `npm test`。

## 五、合规提示

- GitHub Pages 主要面向个人与开源项目展示，小规模展示广告很常见，但不适合大规模商业化运营；流量做大后建议迁移到 Cloudflare Pages 或独立服务器。
- 提取内容仅供个人学习与灵感参考，请尊重原创作者版权。
