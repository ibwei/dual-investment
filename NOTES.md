# 实际用到的接口

2026-12-08 在本环境探过。公开接口都能直接返回 BTC 双币产品，不需要密钥。官方文档里的签名接口只作为备用。

## Bitget

网页 [https://www.bitget.com/finance/dual-investment](https://www.bitget.com/finance/dual-investment) 的前端模块把列表打到：

- `POST https://www.bitget.com/v1/finance/dualInvest/product/template/list/v2`  
  币种模板。`directionList[].tradeTokenName` 是投入币：`USDT` 为低买，标的币为高卖。
- `POST https://www.bitget.com/v1/finance/dualInvest/product/list/v3`  
  请求体含 `productTokenId`、`tradeTokenId`、`direction`、`pageNum`、`pageSize`（500）、`vipProduct: 0`。  
  返回 `data.pageProduct.items[]`：`targetPrice`、`apy`（百分数，427.94 表示 427.94%）、`settleDate`（毫秒，北京时间 16:00）、`productSubId`、`status`（2 为可申购）。  
  同一档普通和 VIP 会一起出现，合并时留年化更高的一条。列表里没有最小/最大申购额。

官方 `api.bitget.com` 的 Earn 文档只有 Simple Earn、SharkFin、On-chain Elite，没有双币产品列表，所以没有签名备用。

现货：`GET https://api.bitget.com/api/v2/spot/market/tickers?symbol=BTCUSDT` 的 `lastPr`。

## OKX

`www.okx.com/zh-hans/earn/dual` 页面本身会进验证码，但下面的 priapi 可以直接调：

- `GET https://www.okx.com/priapi/v2/sfp/dcd/currency-pair`  
  币种。`altCurrency=USDT` 的 `currency` 算作 OKX 有这个币。里面的 `currencyId` / `altCurrencyId` 是查产品的真正参数。`baseCcy=ETH` 这种写法会被忽略，一直返回 BTC。
- `GET https://www.okx.com/priapi/v2/sfp/dcd/products?t=<毫秒>&currencyId=<标的>&altCurrencyId=<计价>&dcdOptionType=PUT|CALL`  
  `PUT` 是低买，`CALL` 是高卖。只写 `optType` 会被忽略，一直返回 CALL。  
  BTC/USDT 的 id 是 `currencyId=0&altCurrencyId=7`，ETH/USDT 是 `currencyId=2&altCurrencyId=7`，其它币从币对接口取，不写死。  
  产品字段：`currency`、`strike`、`annualYield`（小数）、`annualYieldPercentage`、`absYield`（这一期收益率）、`settlementTime`、`ndBrokerProductId`（形如 `BTC-USDT-261209-44000-P`）、`status`（1 为在售）。返回后再丢掉 `currency` 对不上的行。没有最小/最大申购额。

现货：`GET https://www.okx.com/api/v5/market/ticker?instId=BTC-USDT`。`last` 是现价，`sodUtc8` 是北京时间 0 点价。

备用签名接口（仅当上面的公开接口失败，且环境变量里有密钥）：

- `GET https://www.okx.com/api/v5/finance/sfp/dcd/products?baseCcy&quoteCcy&optType=P|C`  
  `OK-ACCESS-KEY` / `SIGN` / `TIMESTAMP` / `PASSPHRASE`。文档要求 Read 权限。

## Binance

`api.binance.com` 从这台机器返回地区限制（HTTP 451）。官网 HTML 有 AWS WAF，但 `www.binance.com/bapi` 可以直接调。双币页实际请求的是：

- `GET https://www.binance.com/bapi/earn/v5/friendly/pos/dc/project/list`  
  查询参数：`investmentAsset`、`targetAsset`、`projectType=DOWN|UP`、`pageIndex`、`pageSize=200`。  
  `DOWN` + 投入 USDT + 目标 BTC = 低买。`UP` + 投入 BTC + 目标 USDT = 高卖。  
  `data.list[]`：`strikePrice`、`apr`（小数，2.77 表示 277%）、`settleTime`、`id`、`minDepositAmount`、`maxDepositAmount`、`canPurchase`、`duration`（取整天数，只用来存 `periodYield`，试算不用它）。
- `GET https://www.binance.com/bapi/earn/v1/friendly/pos/dc/underlying/overview?isMatchUserAsset=false&uiMode=PRO_MODE`  
  `data.list[].asset` 是有双币产品的币。

现货不走 `api.binance.com`（地区限制），改用：

- `GET https://data-api.binance.vision/api/v3/ticker/price?symbol=BTCUSDT`

备用签名接口（公开 bapi 失败且配置了密钥时）：

- `GET https://api.binance.com/sapi/v1/dci/product/list?optionType=PUT|CALL&exercisedCoin&investCoin`  
  头 `X-MBX-APIKEY`，query 加 `timestamp` 和 HMAC SHA256 `signature`。这台机器上该主机返回 451，签名也过不去。

## Binance 403

公开网页接口不需要 API 密钥。请求带上网页同款头：`clienttype: web`、`lang: zh-CN`、`origin`、`referer`。从这台开发机访问是 200。线上如果仍是 403，返回的是币安风控 HTML，不是「缺 Key」。页脚不再把这段 HTML 原文打出来，只写「对方拒绝了这次请求」。签名接口 `api.binance.com` 在部分机房还会被地区限制，配了只读密钥也未必能通。

## Bybit

官方公开接口，不需要密钥：

- `GET https://api.bybit.com/v5/earn/advance/product?category=DualAssets&coin=BTC`
- `GET https://api.bybit.com/v5/earn/advance/product-extra-info?category=DualAssets&productId=`

低买读 `buyLowPrice`，高卖读 `sellHighPrice`。`apyE8 / 1e8` 是年化小数。`api.bybit.com` 和 `api.bytick.com` 从部分网络会被 CloudFront 按国家 403，这同样不是缺密钥。现货用 `/v5/market/tickers?category=spot`。

申购页：`https://www.bybit.com/zh-MY/earn/dual-asset`

## Gate

公开接口，不需要密钥：

- `GET https://api.gateio.ws/api/v4/earn/dual/investment_plan?coin=BTC&type=put|call&quote_currency=USDT`

`type=put` 是低买，`call` 是高卖。`exercise_price` 是目标价，`delivery_time` 是秒级到期时间（北京时间 16:00），`apy_display` 是年化小数（`7.97` = 797%）。分页参数对这个接口不生效，一次返回该币该方向的全部在售档。币种列表用同一接口不带 `coin`，结果在进程里缓存 10 分钟。

现货：`GET https://api.gateio.ws/api/v4/spot/tickers?currency_pair=BTC_USDT`

申购页：`https://www.gate.com/zh/dual-currency-investment`

## 现价

`spot.ref` = 各家里成功取到的最新价的算术平均。`spot.sod` 只用 OKX 的 `sodUtc8`。某一家行情失败时，对应字段为 `null`，其他家继续算。
