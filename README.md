# 双币赢年化对比

把 **Bitget、OKX、Binance、Bybit、Gate** 的双币赢按到期日和目标价对齐，比较同一档的年化，并做收益试算。只比价、只跳转到各家申购页，不代客下单。

数据来自各家公开接口，仅供参考，以下单页为准。本工具与三家交易所没有合作关系。

## 运行

```bash
npm install && npm run dev
```

浏览器打开 [http://localhost:3000](http://localhost:3000)。默认是 BTC 低买。

本地 Node 生产构建仍然是 Next：

```bash
npm run next:build && npm start
```

不需要任何 API 密钥就能看到三家报价。密钥只在对应公开接口失败时，由服务端备用。

## 部署到 Cloudflare

页面有服务端接口（`/api/compare`、`/api/coins`），不能做成静态导出。用 [vinext](https://vinext.dev/) 跑在 Cloudflare Workers 上，Worker 名是 `tools`。原来的 `npm run dev` 仍然可用。

`npx wrangler deploy` 不能部署这份 Vite 插件 v2 的产物。构建是 `vite build`，部署走 `cf deploy --prebuilt`。`npm run deploy:vinext` 就是这一步，并且跳过再次构建。

Workers Builds（Git 集成，不是 GitHub Actions）请填：

| 项 | 值 |
| --- | --- |
| 仓库 | `ibwei/tools` |
| 生产分支 | `master` |
| Build command | `npm run build` |
| Deploy command | `npm run deploy:vinext` |
| Worker 名 | `tools`（写在 `cloudflare.config.ts`） |

本机一次做完构建和部署：`npm run deploy`。部署前需要 `npx cf auth login`。

自定义域名 `tools.berrylabs.online` 不写进部署配置。第一次 CI 只创建 Worker `tools`。Worker 出现之后，再在 Cloudflare 控制台给它加 Custom Domain。配置里如果带上这个域名，而 zone 还没就绪，第一次部署会失败。

缓存选的是不共享（`cdn-cache=none`、`data-cache=none`、`image-optimization=none`）：这个工具不用 `next/image`，报价缓存在单次 Worker 实例的内存里，大约 10 秒。

## 环境变量

复制 `.env.example`。全部可选。

| 变量 | 作用 |
| --- | --- |
| `OKX_API_KEY` / `OKX_API_SECRET` / `OKX_API_PASSPHRASE` | 公开接口失败时，改用签名的 `GET /api/v5/finance/sfp/dcd/products`。密钥只需 Read。 |
| `BINANCE_API_KEY` / `BINANCE_API_SECRET` | 备用。`www.binance.com` 走 CloudFront，Worker 会被 403；页面先请求币安备用域名 `www.binance.info` 的同一条公开接口。签名接口 `api.binance.com` 对 Cloudflare 出口会回 451 地区限制，密钥加上也不一定能读到。不要把密钥发到对话或写进仓库。 |

密钥只留在服务端。页面不会向浏览器要密钥，也不会发起申购。

## 接口

- `GET /api/compare?base=BTC&quote=USDT&dir=buy|sell`  
  `fresh=1` 跳过 10 秒缓存。`dir=buy` 是低买（投入 USDT），`dir=sell` 是高卖（投入标的币）。
- `GET /api/coins?quote=USDT`  
  热门币和全部币，以及每家有没有这个币。

服务端把三家结果缓存约 10 秒。某一家失败时，其它家照常返回，`errors` / `status.*.error` 里写原因。

## 对齐规则

每一行的键是 **北京时间到期日 + 目标价**。三家都在到期日 16:00（北京时间）结算，目标价按数值对齐（去掉浮点尾巴）。同一家、同一档有多条时，保留年化更高的那条（Bitget 的 VIP 档如果更高，会盖过普通档）。

| 字段 | 含义 |
| --- | --- |
| `matched` | 至少两家有这一档 |
| `matchedAll` | 三家都有这一档 |
| `better` | 年化严格最高的那一家。并列时为 `null` |
| `spread` | 最高年化 − 次高年化，大于等于 0。只有一家时为 `null` |

年化 `apr` 是小数：`0.075` 表示 7.5%。页面上的利息按 `投入 × apr × 剩余天数 / 365` 算，不用交易所取整后的「天数」，避免快到期时把低年化算成利息更多。

现价 `spot.ref` 是三家现货最新价里能取到的那些的平均数。`spot.sod` 是 OKX 行情的北京时间 0 点价，用来算「今日涨跌」。

## 图上的交易所勾选

阶梯上方可以勾选要看的交易所，选择记在本次浏览器会话里。

- 只勾 1 家：单列年化。
- 勾 2 家：目标价在中间，左边是这一档年化更高的一家，右边是更低的一家。
- 勾 3 家：每一档一条横向柱状图，年化高的柱排在上面。

整列始终按目标价排：低买从高到低，高卖从低到高，都是离现价由近到远。不按年化重排档位。

## 数据从哪来

每家实际用的地址写在 [NOTES.md](NOTES.md)。三家目前都有不需要密钥的公开网页接口，所以本地打开就能比。

公开接口不是官方文档里的稳定 OpenAPI，路径变了就会失败。失败时如果配了 OKX 或 Binance 密钥，服务端会再试签名接口。Bitget 的官方 Earn API 没有双币产品列表，没有签名备用。
