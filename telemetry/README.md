# IndexGuard telemetry Worker

可选匿名使用统计（默认关闭）的服务端。只接收用户主动开启后的匿名汇总事件，只保存按天聚合计数，不保存 URL、页面内容、账号、设备标识或 IP 原始值。

## Endpoint

- Event: `https://indexguard-telemetry.yysam123456.workers.dev/event`
- Stats: `https://indexguard-telemetry.yysam123456.workers.dev/stats`（需要 `Authorization: Bearer <STATS_TOKEN>`）
- Health: `https://indexguard-telemetry.yysam123456.workers.dev/health`
- Plans: `GET /license/plans`（公开套餐目录）
- Verify: `POST /license/verify`（body: `{"key":"IG1-...","product":"userscript","version":"1.5.0"}`；返回 plan / features / limits / expiresAt）
- Admin issue: `POST /admin/license/issue`（`Authorization: Bearer <LICENSE_ADMIN_TOKEN>`；body: `{"plan":"pro|team|enterprise","days":30,"label":"..."}`）
- Admin revoke: `POST /admin/license/revoke`（同上鉴权；body: `{"key":"IG1-..."}`）

许可证表 `licenses` 只保存 `key_hash`（SHA-256）、plan、label、签发/到期时间、吊销标记与最近校验时间，不保存明文授权码。`LICENSE_ADMIN_TOKEN` 是 Worker secret，不写进仓库；校验接口不接收 URL、页面内容或匿名统计字段。

## 本地查询统计

统计令牌在部署机 `~/.indexguard-telemetry-token`（已设 600 权限），并已作为 Worker secret `STATS_TOKEN` 上传。

```bash
bash telemetry/stats.sh
```

或直接：

```bash
curl -s -H "Authorization: Bearer $(cat ~/.indexguard-telemetry-token)" \
  https://indexguard-telemetry.yysam123456.workers.dev/stats | python3 -m json.tool
```

## 数据口径

- `event=scan`：每次主动开启统计后的扫描完成事件（成功或失败各一条）；`ruleIds` 仅为本次触发的问题规则 ID。
- `event=opt_in`：用户勾选开启时发送一次。
- `event=export`：用户导出报告时发送，仅含格式 `html|md|json`。
- 服务端按天聚合；不存原始事件表，不存 URL / 页面内容 / IP / 设备 ID。
- 不重试；统计请求失败不影响扫描或报告导出。

## 重新部署

```bash
cd telemetry
npx --yes wrangler@4 d1 execute indexguard-telemetry --remote --file=schema.sql
npx --yes wrangler@4 deploy
```

`STATS_TOKEN` 是 Worker secret，不写进 `wrangler.toml` 或仓库。
