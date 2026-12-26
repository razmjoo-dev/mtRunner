<div dir="rtl">

# دو اندیکاتور شخصی — خارج از برنامه

طبق درخواست شما، کد این دو اندیکاتور **از خود برنامه پاک شده است**. دیگر همراه APK ساخته نمی‌شوند و در فهرست «اندیکاتورهای من» نمی‌آیند. کدشان اینجاست تا خودتان دستی وارد کنید.

| فایل | چیست |
|---|---|
| [`msMTF.js`](msMTF.js) | اسیلاتور MTF — یک اسیلاتور روی کندل‌های ۱، ۳، ۵ و ۳۰ دقیقه که هم‌زمان کشیده می‌شود، هر تایم‌فریمی که نمودار نشان می‌دهد. بازنویسی `msMTF.mq5`. |
| [`hboxMTF.js`](hboxMTF.js) | باکس MTF — روی هر تایم‌فریم، هر رشتهٔ کندل اشباع خرید یا اشباع فروش یک باکس می‌شود که تا جایی ادامه پیدا می‌کند که قیمت از آن دور شود یا باکس تازه‌تری رویش بیفتد. کندل‌ها را هم رنگ می‌کند و برابرهای اشباع خود نمودار را علامت می‌زند. بازنویسی `HboxMTF v2`. |

## چطور وارد برنامه کنم

1. در برنامه، نوار ابزار بالای نمودار را باز کنید.
2. دکمهٔ **«اندیکاتورهای من»** (آیکون `</>`) را بزنید.
3. **«+ اندیکاتور تازه»** را بزنید.
4. محتوای `msMTF.js` را کامل کپی و جای‌گذاری کنید، بعد **«ذخیره و اجرا»** را بزنید.
5. همان کار را برای `hboxMTF.js` تکرار کنید.

کد در حافظهٔ گوشی ذخیره می‌شود و با هر بار باز کردن برنامه اجرا می‌شود. بعد از وارد کردن، روی نام اندیکاتور در همان فهرست بزنید تا هر وقت خواستید کدش را ببینید یا اصلاح کنید.

> **توجه:** چون این کدها دیگر همراه برنامه نیستند، دکمهٔ «بازگشت به نسخهٔ اصلی» برایشان وجود ندارد و دکمهٔ **«حذف»** برمی‌گرداند. یک نسخه از فایل‌ها را جای دیگری هم نگه دارید.

## چرا مقادیر ورودی کنار اسمشان نوشته نمی‌شوند

نمودار در ردیف راهنما، مقدار عددی ورودی‌ها را کنار نام اندیکاتور می‌نویسد (مثل «EMA 20»). برای اندیکاتورهای خودِ این برنامه این اعداد حذف شده‌اند، چون تکرار آنچه در پنجرهٔ تنظیمات هست و جای نام را می‌گیرند. این کار در `vite.config.ts` انجام می‌شود؛ اگر هرگز نسخهٔ TradeCanvas عوض شد، ساخت با یک پیام روشن متوقف می‌شود تا دوباره بررسی شود.

## تست‌ها

هر دو فایل با خروجی خودِ متاتریدر مقایسه شده‌اند؛ مرجع‌ها و اسکریپت‌ها در [`tests/`](tests/) هستند:

```
npm run test:user-indicators
```

این تست‌ها به `msMTF.mq5` و `HboxMTF v2` اصلی در یک متاتریدر واقعی نیاز ندارند — خروجی آن‌ها قبلاً در پوشهٔ `tests/*-reference/` ذخیره شده است. برای گرفتن مرجع تازه، `DumpInd.mq5` و `DumpBox.mq5` را در متاتریدر اجرا کنید (روی نمودار نماد `BRIDGE`).

</div>

---

## The code, on its own

These two files are the author's own indicators, taken out of the app at his request. They are
ordinary indicator files in the sense of [the guide](../docs/indicator-guide.md): each calls
`defineIndicator(...)` once, and each runs in its own worker with no network and no way to
MetaTrader.

`tests/` holds the reference data they were checked against and the scripts that check them:

```
npm run test:user-indicators
```

`compare.mjs` runs `msMTF.js` over the bars MetaTrader dumped and compares every line with what the
original `msMTF.mq5` drew on the same bars. `hbox.mjs` does the same for `hboxMTF.js` against every
box, cross and candle colour the original drew. `DumpInd.mq5` and `DumpBox.mq5` are the scripts that
wrote the reference data; `HboxProbe.mq5` is the original indicator with its objects kept in memory,
which is what `hbox.mjs` reads.
