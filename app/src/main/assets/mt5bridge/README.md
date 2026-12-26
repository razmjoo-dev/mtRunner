# PhoneBridge — the expert advisor

The chart app does not run MetaTrader. MetaTrader runs in a Winlator installed separately on
the phone, and this expert advisor is what lets the app talk to it.

**The app listens and the expert connects.** MetaTrader's socket API has no `SocketListen` and no
`SocketAccept` — an expert can open a connection but never wait for one — so the expert is the one
that dials `127.0.0.1:5500`, where the app is listening. Start the app first; the expert then
connects by itself, and connects again after the app is restarted.

## What to do

1. Copy `PhoneBridge.mq5` into `MQL5/Experts/` of the MetaTrader that runs in your Winlator.
2. Open it in **MetaEditor** and press **F7** to compile.
3. Copy the `PhoneBridge.ex5` that MetaEditor makes into `MQL5/Experts/` as well.
4. Attach the expert to any chart. It needs no inputs and draws nothing.
5. Make sure MetaTrader is logged in to your broker.

**The `PhoneBridge.ex5` in this folder is older than the source** — the socket is new. Compile
the `.mq5` yourself; the `.ex5` here will not talk to the app.

## What it answers

`hello`, `symbols`, `symbol`, `watch`, `bars`, `deals`, `order`, `modify`, `cancel`, `protect`,
`close`, `reverse`, `live`, `quit`.

A request is `key=value` lines ended by an empty line. The answer is one JSON document ended by
an empty line, and it carries the `id` of the request it answers. `op=live` returns what is true
now — account, positions, orders, quotes, watched series.

It also still serves the file protocol (`MQL5/Files/bridge/in/*.req` and `out/*.res`) for a
terminal the app runs itself, which the app no longer does.

## If MetaEditor complains

The four socket functions this needs are `SocketCreate`, `SocketConnect`, `SocketRead` and
`SocketSend`, and they have been in MQL5 since the socket API appeared. If one of them is
missing, the terminal is too old to talk to the app.
