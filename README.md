# 双币赢年化对比

把 **Bitget、OKX、Binance、Bybit、Gate** 的双币赢按到期日和目标价对齐，比较同一档的年化，并做收益试算。只比价，只跳转到各家申购页，不代客下单。

这一版从 [@chaozuoye](https://x.com/chaozuoye) 的 [zuoye.si/dual](https://zuoye.si/dual) 扩展而来。原版比较 OKX 和 Binance，这里加上 Bitget、Bybit、Gate。

数据来自各家公开接口，仅供参考，以下单页为准。本工具与这些交易所没有合作关系。

## 运行

需要 Node.js 22。

```bash
npm install
npm run dev
```

浏览器打开 [http://localhost:3000](http://localhost:3000)。默认是 BTC 低买。不配置任何密钥也能看到报价；某一家接口失败时，其它家照常显示。

本地 Node 生产构建：

```bash
npm run next:build && npm start
```

`npm run build` 是给 Cloudflare 用的 Vite 构建，不是 `next build`。

## 环境变量

复制 `.env.example` 为 `.env.local`。全部可选。密钥只留在服务端，不要提交，也不要发到聊天里。页面不会向浏览器要密钥。

| 变量 | 作用 |
| --- | --- |
| `BINANCE_PROXY_URL` | 币安公开接口的转发前缀。设置后，请求发到 `${BINANCE_PROXY_URL}/bapi/...`，由那台机器自己的 IP 去访问币安。Cloudflare 出口经常被币安 403 或 451，自建部署时用这个绕开。 |
| `BINANCE_PROXY_TOKEN` | 转发出如果校验 `x-proxy-token`，把同一串填在这里。转发不校验就可以留空。 |
| `OKX_API_KEY` / `OKX_API_SECRET` / `OKX_API_PASSPHRASE` | 公开接口失败时，改用签名的 `GET /api/v5/finance/sfp/dcd/products`。只需 Read。 |
| `BINANCE_API_KEY` / `BINANCE_API_SECRET` | 公开接口和转发都失败时，改试签名的 `GET /sapi/v1/dci/product/list`。部分机房 IP 仍会 451，有密钥也不一定通。 |

`server/binance-forward.mjs` 是一个最小转发：只听 `127.0.0.1`，把 `/bapi/...` 转到 `www.binance.com`。用环境变量 `BINANCE_PROXY_TOKEN` 和 `PORT`（默认 8788）。前面再接自己的反向代理，把对外路径指到这个端口。仓库里的 `cloudflare.config.ts` 把 `BINANCE_PROXY_URL` 写成了当前线上用的转发地址；自己部署时改成你的地址，或删掉这行、改用环境变量。

## 接口

- `GET /api/compare?base=BTC&quote=USDT&dir=buy|sell`  
  `fresh=1` 跳过约 10 秒的内存缓存。`dir=buy` 是低买（投入 USDT），`dir=sell` 是高卖（投入标的币）。
- `GET /api/coins?quote=USDT`  
  热门币和全部币，以及每家有没有这个币。

某一家失败时，其它家照常返回。原因在 `errors` 和 `status.<venue>.error`。

## 对齐规则

每一行的键是 **北京时间到期日 + 目标价**。各家都在到期日 16:00（北京时间）结算，目标价按数值对齐（去掉浮点尾巴）。同一家、同一档有多条时，保留年化更高的那条（Bitget 的 VIP 档如果更高，会盖过普通档）。

| 字段 | 含义 |
| --- | --- |
| `matched` | 至少两家有这一档 |
| `matchedAll` | 接入的每一家都有这一档 |
| `better` | 年化严格最高的那一家。并列时为 `null` |
| `spread` | 最高年化 − 次高年化，大于等于 0。只有一家时为 `null` |

年化 `apr` 是小数：`0.075` 表示 7.5%。页面上的利息按 `投入 × apr × 剩余天数 / 365` 算，不用交易所取整后的天数。

现价 `spot.ref` 是能取到的各家现货最新价的平均数。`spot.sod` 是 OKX 行情的北京时间 0 点价，用来算今日涨跌。

## 页面

阶梯上方可以勾选要看的交易所，选择记在本次浏览器会话里。

- 只勾 1 家：单列年化。
- 勾 2 家：目标价在中间，左边是这一档年化更高的一家。
- 勾 3 家及以上：每一档里每家一行，年化高的排在上面。

整列按目标价排：低买从高到低，高卖从低到高。点价格、名称或柱子是选中这一档，不会跳转。申购按钮在右侧收益试算里，新窗口打开各家页面。

右上角可以切换中文和 English。

## 部署

页面有服务端接口，不能做成纯静态站。可以用 Next 自己跑，也可以用 [vinext](https://vinext.dev/) 跑在 Cloudflare Workers 上。

```bash
npm run build
npx cf auth login
npx cf deploy --prebuilt
```

`npm run deploy` 是构建再部署。`npx wrangler deploy` 不能部署这份 Vite 插件 v2 的产物。

Worker 名写在 `cloudflare.config.ts`。自定义域名不要写进配置，等 Worker 创建成功后再在 Cloudflare 控制台添加。报价缓存在单个 Worker 实例的内存里，大约 10 秒，所以没有打开共享的 CDN 缓存。

交易所密钥如果要配，用 Worker 的 Secrets，不要用明文 Variables。明文变量和仓库配置不一致时，无人值守的 `cf deploy` 会中止，构建日志还可能把值打出来。

## 数据从哪来

每家实际用的地址、字段和已知的地区限制写在 [NOTES.md](NOTES.md)。公开接口不是官方文档里的稳定 OpenAPI，路径变了就会失败。
