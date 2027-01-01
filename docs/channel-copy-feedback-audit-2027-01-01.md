# IndexGuard 渠道文案与反馈巡检（2027-01-01）

本轮目标：把对外文案统一为「用户痛点 → 解决什么问题 → 为什么想用」的收益导向，并逐个检查已发布渠道，确认反馈。

## 已完成更新

| 渠道 | 文案/链接状态 | 用户反馈 |
|---|---|---|
| 官方落地页 GitHub Pages | 已更新并部署：中文标题「页面不收录、打开白屏、投稿总被拒？两分钟查清原因，并告诉你怎么修」+ 中英场景卡、适用人群、边界与隐私、完整 56 条规则目录 | — |
| Web 工作台 Worker | 已重建并部署；首页英文收益导向标题 + 场景卡 + 规则目录 | — |
| GitHub 仓库 | README tagline 已改；repo description 改中英收益导向；homepage 设为 GitHub Pages；topics 已补 SEO/userscript 等 | Issues 0 |
| GitHub Release v1.8.12 | body 已 PATCH 为中英双语收益导向；保留 56 条规则链接、限制与隐私口径 | 无评论/反馈 |
| GreasyFork | v1.8.12，脚本元数据 + 附加信息已自动同步；旧 doubao 链接已移除 | 总安装 1，日安装 0，评分 0，反馈 0 |
| OpenUserJS | v1.8.12，脚本简介与长描述已更新；Homepage/Support 改为 GitHub Pages/GitHub Issues | Installs 6，Rating 0，Issues 无反馈 |
| Dev.to | 文章 id 5412136：标题、正文替换为英文收益导向长文（页面实测 0 reactions / 0 comments / views <25） | 0 评论、0 点赞 |
| Hashnode | 标题、正文替换为同款英文收益导向长文，公开页已生效 | 0 评论 |
| 掘金 | 标题、正文替换为中文收益导向长文；已更新成功 | 0 评论、0 点赞 |
| 知乎 | 标题、正文更新为中文收益导向；使用纯文本版本避免编辑器显示 Markdown 符号 | 0 评论 |
| SegmentFault 思否 | 标题、正文替换为中文收益导向长文；提交更新成功 | 0 评论 |
| 腾讯云开发者社区 | 标题、正文替换为中文收益导向长文；已提交发布（平台审核中）；公开页标题已更新 | 0 评论 |
| TinyLaunch | tagline、description 已更新为英文收益导向；公开页已生效 | Comments 0，votes 0 |
| Mastodon @samkaibuilds | 通过 Cloudflare 邮箱 hello@craftisle.com 找回并登录；旧帖已编辑为英文收益导向，隐私口径改为「默认上传匿名行为与扫描摘要，不上传报告正文/DOM/截图/页面正文」 | 0 favourites / 0 reblogs / 0 replies |
| LearnKu | 通过 Cloudflare 邮箱 hello@craftisle.com 重置密码并登录；文章 98674 标题与正文已改为收益导向（7 层 56 条规则、四类场景、隐私口径与扫描限制） | 0 评论；页面显示 0 赞 / 0 收藏 |
| Product Hunt | 已登录 Sam Yy 并编辑 launch：tagline 改为「Page not indexed, blank, or rejected? Find why in 2 minutes.」，description 改为收益导向并纠正隐私口径，Visit website 改为 GitHub Pages（旧 doubao.link 链接已替换） | 0 points / 0 comments / 1 follower |
| Fazier | 使用原始账号 hello-1005 登录并更新公开页：tagline 改为「Page not indexed, blank, or rejected? Find why in 2 minutes.」，description / features / use_cases 改为收益导向并移除 local-only、no upload、no tracking 旧口径；旧置顶评论已删除，换成更正后的作者评论；产品链接为 GitHub Pages | 0 upvotes；1 条评论（作者自评），无真实用户反馈 |
| Peerlist | tagline 改为「Page not indexed, blank, or rejected? Find why in 2 minutes.」，description 改为收益导向并移除 local-only 旧口径；产品页作者显示同步为 Sam Carter | 当前可见无用户反馈 |
| GitHub Release / OpenUserJS / GreasyFork 旧链接 | 把 `tcnhnahz8w8j.doubao.link/app/app_17mxbyp5w2s` 替换为 GitHub Pages / GitHub Issues | — |

## 公开昵称统一为 Sam Carter

为避免在公开渠道暴露真实姓名，所有已发布站点中此前使用真实姓名或旧展示昵称的注册资料已统一改为英文名 **Sam Carter**（first name `Sam`，last name `Carter`）。

| 渠道 | 修改位置 | 核验结果 |
|---|---|---|
| Fazier | 原始账号 `hello@craftisle.com`（username `hello-1005`）profile basic | 资料页与 launch 页均显示 Sam Carter |
| Peerlist | `/user/settings/profile` 基本资料 | 资料页、侧栏与产品页均显示 Sam Carter |
| Mastodon | `mstdn.party/profile/edit` 显示名称 | 公开 API `display_name: Sam Carter` |
| Hashnode | `hashnode.com/settings` Full name | 公开资料页 title / byline 显示 Sam Carter |
| TinyLaunch | `/dashboard/profile` Maker Profile | 公开 launch 页显示 `by Sam`，Maker Profile 为 Sam Carter |
| Product Hunt | `/my/details/edit` Name（原 `Sam Yy`） | 资料页、产品页显示 Sam Carter |
| Dev.to | `/settings/profile` Name（原 `yysam123456-source`） | 公开 API `name: Sam Carter` |

说明：各站点 handle（如 `@kaibuilds`、`@samkaibuilds`、`kaibuilds`、`yysam123456source`、`sam_yy`）是账号句柄而非真实姓名或展示昵称，本次未改动。

## 需要登录/人工协助或平台限制，尚未更新

| 渠道 | 残留旧文案 | 阻塞原因 | 待办 |
|---|---|---|---|

| DevHunt | slogan "56-rule on-page SEO audit userscript"、description 仍写 local-only | 免费队列（13,339 tools ahead）；编辑被平台锁定为需付费 launch（$19 起，「Editing needs a paid launch」） | 免费不能改；若接受付费或删掉重投免费队列需用户决策（重投会失去当前排队位） |
| TinyShelf | 描述仍写 "local-only ... nothing is sent" | 页面无登录入口与编辑入口；无法找到账号后台 | 需找提交确认邮件或平台联系入口修改；当前无反馈区 |
| Hacker News | 旧标题 "IndexGuard Lite – One-click on-page SEO audit userscript (56 universal rules)" | 未登录；且发布已 2 天，超过可编辑窗口 | 无法改标题；当前 2 points、0 评论；如需补充可登录后发评论说明新版 |
| Uneed | 待平台审核（未上线） | 非公开已上线渠道；当前未处理 | 上线后再同步文案；当前不出现在公开巡检 |
| Launching Next | 队列约 4 个月，未上线 | 非公开已上线渠道 | 上线后再同步文案 |

## 用户反馈结论

本轮巡检中，所有已发布渠道**未发现真实用户反馈或评论**（GitHub Issues 0、Dev.to 0/0、Hashnode 0、Mastodon 0/0/0、Juejin 0、知乎 0、SegmentFault 0、腾讯云 0、TinyLaunch 0、Fazier 仅作者自评且 0 upvotes、Product Hunt 0）；唯一互动指标为 Hacker News 2 points（0 评论）与 OpenUserJS 6 次安装、GreasyFork 1 次安装。先把隐私/文案冲突清理完，再继续观察渠道转化。
