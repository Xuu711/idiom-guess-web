# 图谜成语屋 · 看图猜成语（网页版）

纯静态、无后端的手机看图猜成语游戏。100 个本地成语题库，每回合随机抽 10 题，每题 60 秒；答得越快分越高，连续答对还有连击奖励。成绩、历史记录和成语本都保存在浏览器本机。

项目使用原生 HTML / CSS / JavaScript，不需要安装依赖、不需要构建、不需要服务器，可直接部署到 GitHub Pages，把网址发给朋友就能玩。

![分享封面](assets/og-cover.png)

## 玩法与计分

| 项目 | 规则 |
| --- | --- |
| 回合 | 10 题，按顺序作答，题目不重复 |
| 计时 | 每题 60 秒，超时自动判为答错 |
| 基础分 | 答对 +10 |
| 速度奖励 | 每剩余 1 秒 +0.5，单题最多 +5 |
| 连击奖励 | 从第 2 次连续答对起，每题 +2，单题最多 +6 |
| 提示 | 显示字数、首字拼音、典故线索，使用一次 -3 |
| 答错 / 超时 | 0 分，并中断连击 |
| 单题下限 | 最低 0 分 |
| 满分 | 10 题全对、0 提示、连击不断、平均用时低于 30 秒 |

答案匹配会忽略空格、全角空格，并处理常见简繁差异。

## 功能

- 100 个成语、100 张本地图片，每局随机抽 10 题
- 60 秒环形倒计时，切换后台后仍按真实时间校准
- 提交后立即显示对错、正确答案、得分明细和成语释义
- 回合结算：总分、答对、错题、超时、提示次数、平均用时、最高连击、满分状态
- 历史记录：每回合时间、分数、错题数、是否满分
- 成语本：自动收录做过的成语，支持搜索和展开释义
- 总积分、最高单回合、最高连击、历史记录保存在 `localStorage`
- 分享游戏 / 分享成绩：支持系统分享面板，桌面端自动复制文案
- 手机优先布局，适配 320px 起的窄屏；带 PWA manifest 和社交分享封面
- 没有登录、没有后端、没有第三方统计或 CDN

## 本地预览

在本目录启动任意静态文件服务器：

```bash
cd D:\pyhomework\idiom-web
python -m http.server 8080
```

然后打开 <http://127.0.0.1:8080>。

不建议直接双击 `index.html`：通过 `file://` 打开时，部分浏览器会限制 `localStorage`、manifest 或剪贴板能力。

## 测试

```bash
node tests/web.test.js
```

当前共 15 项测试，覆盖计分边界、简繁匹配、随机抽题、回合统计、满分判定、存档累计与损坏回退、100 个成语字段、图片尺寸、脚本加载顺序、题库同步和分享资源。

## 目录结构

```text
idiom-web/
├─ index.html               # 单页入口
├─ css/styles.css           # 全部样式与响应式布局
├─ js/
│  ├─ core.js               # 计分、判题、抽题、回合统计（可在 Node 中测试）
│  ├─ store.js              # localStorage 存档与内存兜底
│  ├─ idioms.js             # 浏览器题库（由 data/idioms.json 生成）
│  └─ app.js                # 路由、页面渲染、计时与交互
├─ data/idioms.json         # 题库源数据
├─ images/idioms/           # 001.png – 100.png，720×540
├─ assets/                  # 图标、头像、分享封面
├─ tools/build-idioms.js    # 由 JSON 重新生成 js/idioms.js
├─ tests/web.test.js        # Node 测试
├─ site.webmanifest         # PWA manifest
└─ .nojekyll                # 告诉 GitHub Pages 不要运行 Jekyll
```

## 修改题库

1. 编辑 `data/idioms.json`，保持每个成语的 `id`、`idiom`、`image`、`difficulty`、`hint`、`meaning` 字段完整。
2. 把对应图片放到 `images/idioms/<id>.png`，建议 720×540、纯白背景、画面中不要出现文字。
3. 重新生成浏览器题库：

```bash
node tools/build-idioms.js
node tests/web.test.js
```

## 发布到 GitHub Pages

> **重要：** `D:\pyhomework` 本身是课程仓库，`origin` 指向 `git.cuc.edu.cn`。不要把本站提交或推送到课程仓库。发布前先把 `D:\pyhomework\idiom-web` 复制到课程仓库之外，例如 `D:\idiom-guess-web`。

### 方法一：GitHub Desktop（推荐，不碰命令行）

1. 把整个 `idiom-web` 文件夹复制到 `D:\idiom-guess-web`。
2. 安装并登录 [GitHub Desktop](https://desktop.github.com/)。
3. `File → Add local repository`，选择 `D:\idiom-guess-web`；如果提示不是 Git 仓库，选择 create a repository。
4. 填写提交信息，点击 `Commit to main`。
5. 点击 `Publish repository`，仓库名建议 `idiom-guess-web`，取消勾选 `Keep this code private`（公开仓库才能免费使用 Pages）。
6. 打开 GitHub 仓库页面：`Settings → Pages`。
7. `Build and deployment → Source` 选择 `Deploy from a branch`，分支选 `main`，目录选 `/ (root)`，点击 `Save`。
8. 等待 1–3 分钟，访问：

```text
https://<你的用户名>.github.io/idiom-guess-web/
```

### 方法二：网页上传

1. 在 GitHub 新建公开仓库 `idiom-guess-web`，不要勾选初始化 README。
2. 进入仓库，点击 `Add file → Upload files`。
3. 把 `D:\idiom-guess-web` 里的**内容**拖进去（不要拖外层文件夹）。文件共 119 个左右，如果一次上传受限制，可以分 2–3 批：先传根文件和 `css/js/data/tests/tools/assets`，再分两批传 `images/idioms` 的图片。
4. 提交后按上面的 `Settings → Pages` 步骤开启 Pages。

### 方法三：命令行

在**复制到课程仓库之外**的目录执行：

```bash
cd D:\idiom-guess-web
git init
git add .
git commit -m "feat: 看图猜成语网页版"
git branch -M main
git remote add origin https://github.com/<你的用户名>/idiom-guess-web.git
git push -u origin main
```

推送前确认 `git rev-parse --show-toplevel` 输出的是 `D:/idiom-guess-web`，而不是 `D:/pyhomework`。

## 部署后建议

### 1. 把分享封面改成绝对地址

社交平台通常不解析相对路径的 `og:image`。部署成功后，把 `index.html` 中的两处：

```html
<meta property="og:image" content="assets/og-cover.png">
<meta name="twitter:image" content="assets/og-cover.png">
```

改成：

```html
<meta property="og:image" content="https://<你的用户名>.github.io/idiom-guess-web/assets/og-cover.png">
<meta name="twitter:image" content="https://<你的用户名>.github.io/idiom-guess-web/assets/og-cover.png">
```

### 2. 用手机打开测试

- 首页显示总积分和“开始新回合”
- 答题页图片完整、倒计时正常
- 提交后出现对错、正确答案和得分明细
- 结算页能看到 8 项统计
- 历史记录和成语本在刷新后仍然存在

### 3. 自定义域名（可选）

在 `Settings → Pages → Custom domain` 填入自己的域名，并按 GitHub 提示配置 DNS。使用自定义域名后，把上面的分享封面地址替换成自己的域名。

## 数据与隐私

- 存档键名：`idiom_guess_web_v1`
- 数据只存在当前浏览器，不上传服务器
- 换浏览器、换设备或无痕窗口不会同步成绩
- 清除站点数据会同时清除总积分、历史和成语本
- 未使用 Cookie、第三方统计、广告或外部字体

## 浏览器支持

建议使用近两年的 Chrome、Edge、Safari 或微信内置浏览器。游戏本身不依赖网络请求，但首次打开需要加载页面和图片。
