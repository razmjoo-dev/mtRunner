<div dir="rtl">

# MT5 Runner

اجرای نسخهٔ ویندوزی متاتریدر ۵ روی اندروید با Proton 11 (arm64ec) و FEXCore.
فورکی از [Winlator-Ludashi](https://github.com/StevenMXZ/Winlator-Ludashi) (مجوز GPLv3)؛ بخش‌های بازی و فروشگاه حذف شده و صفحهٔ «برنامه‌های نصب‌شده» اضافه شده است.

## کد اضافه‌شده

همه در `app/src/main/java/com/winlator/cmod/mt5/`:

| فایل | کار |
|---|---|
| `Mt5HomeActivity.kt` و `Mt5HomeScreen.kt` | صفحهٔ اصلی: آیکون‌ها، مسیرها، انتخاب فایل نصب |
| `InstalledPrograms.kt` و `ShellLink.kt` | پیدا کردن برنامه‌های نصب‌شده از میان‌برهای ویندوز و Program Files |
| `InstallerFile.kt` | بررسی و کپی فایل نصب |
| `LaunchEntry.kt` | فایل اجرای هر برنامه |
| `Mt5Runtime.kt` | ساخت محیط ویندوز و تنظیمات مخصوص متاتریدر |
| `TradeActivity.kt` | میز معامله: WebView با صفحهٔ `assets/trade` |
| `HiddenTerminal.kt` | اجرای متاتریدر بدون پنجره (درایور نمایش `null` در Wine) و وصل کردن آن به صفحه |
| `BridgeFiles.kt` | فایل‌های بین برنامه و اکسپرت، تنظیم شروع و گزارش متاتریدر |

## میز معامله

- `trade-ui/`: رابط معامله (TypeScript) روی [TradeCanvas](https://github.com/bonguynvan/tradecanvas) (مجوز MIT). ساخت: `npm ci && npm run build && npm run assets` (دومی `dist` را در `app/src/main/assets/trade` کپی می‌کند).
- `trade-ui/src/indicators/boxBreakout.js`: اندیکاتور استراتژی که همراه برنامه است — از سقف و کف هر کندل دو خط می‌کشد که تا جایی ادامه دارند قیمت از آن‌ها عبور نکند؛ عبور در هر جهت یک پوزیشن ثبت می‌کند (فقط یک پوزیشن در لحظه)، با استاپ و تیپی دستی یا خودکار، مارجین کال، سرمایهٔ اولیه و حجم نسبتی، و جدول آمار روی نمودار. معاملات را روی تاریخچهٔ بارگذاری‌شده می‌شمارد و می‌کشد؛ سفارشی به بروکر نمی‌رود.
- `trade-ui/src/dock.ts`: سه دایرهٔ کوچک پایین چپ نمودار — کرسر، پنل معامله، و دکمهٔ رفتن به کندل زنده.
- `trade-ui/src/bar.ts` نوار بالا، `panel.ts` پنل معامله، `clock.ts` تبدیل ساعت بروکر به زمان واقعی (نمایش به وقت ایران).
- `trade-ui/vite.config.ts` هنگام ساخت دو چیز را در TradeCanvas عوض می‌کند: برچسب معامله‌ها را به سمت چپ خط می‌برد، و مقدار ورودی‌ها را از کنار نام اندیکاتورهای خودِ برنامه در ردیف راهنما حذف می‌کند. با عوض شدن نسخهٔ TradeCanvas، ساخت با پیام روشن متوقف می‌شود تا دوباره بررسی شود.
- `trade-ui/test/`: اجرای صفحه روی یک متاتریدر پنهان واقعی، بدون گوشی (`bridge-server.mjs` و `e2e.mjs`)، و تست منطق `boxBreakout` (`boxBreakout.mjs`).
- `trade-ui/user-indicators/`: دو اندیکاتور شخصی (`msMTF` و `hboxMTF`) که از خود برنامه پاک شده‌اند؛ کدشان اینجاست تا دستی وارد شود، همراه با مرجع و تستشان.

### کرسر

دکمهٔ کرسر در پایین چپ نمودار است. روشن بودنش نمودار و پنل اوسیلاتور را ثابت نگه می‌دارد (دیگر به کندل تازه نمی‌رود و مقیاس قیمتش عوض نمی‌شود) و نشانگر را روی همهٔ نمودارها هم‌زمان می‌کند، تا با کشیدنش یک زمان را هم روی قیمت و هم روی هر اوسیلاتور خواند. خاموش کردنش نشانگر را پاک می‌کند، نمودار را به کندل زنده برمی‌گرداند و همگامی نشانگر را به حالی که خودتان گذاشته بودید برمی‌گرداند. دکمهٔ کنارش هم، هر وقت خواستید، دقیقاً روی کندل زنده می‌رود.

### نوشتن اندیکاتور

**[`trade-ui/docs/indicator-guide.md`](trade-ui/docs/indicator-guide.md)** — راهنمای کامل: قالب کد، ورودی‌ها، هر نوع plot، شکل‌ها (`box`، `line`، `label`، `polyline` و `table`)، `mtf` و `chart`، کتابخانهٔ `ta`، دکمه‌ها، محدودیت‌های محیط اجرا، چک‌لیست و دو نمونهٔ کامل. همان فایل را به هر هوش مصنوعی بدهید تا اندیکاتور بنویسد.

خلاصه: `calculate` علاوه بر خط‌ها می‌تواند `drawings` برگرداند؛ شکل‌ها با `{ time, value }` جای گرفته می‌شوند و `table` جدولی از اعداد در گوشهٔ نمودار است. شکل با `behind: true` پشت کندل‌ها کشیده می‌شود، به شرطی که اندیکاتور یک plot از نوع `background` داشته باشد. `buttons: { show, items: [{ input, label, colorInput }] }` دکمه‌های کوچکی بالای نمودار می‌گذارد. `chart.point` کوچک‌ترین گام قیمت نماد است و `chart.contract` / `chart.tickSize` / `chart.tickValue` می‌گویند یک حرکت قیمت چقدر پول است. مقدار عددی ورودی‌های اندیکاتورهای خودِ برنامه کنار نامشان نوشته نمی‌شود. نمونه: `boxBreakout.js`.

- `app/src/main/assets/mt5bridge/`: اکسپرت `PhoneBridge` (سورس و نسخهٔ کامپایل‌شده) و نماد `BRIDGE` که نمودار اکسپرت روی آن باز می‌شود. بعد از تغییر `.mq5` باید در MetaEditor دوباره کامپایل شود.

## ساخت

JDK 17 و Android SDK 35 لازم است. فایل‌های بزرگ Proton و imagefs هنگام ساخت خودکار دانلود می‌شوند.

</div>

```
./gradlew :app:assembleRelease
```

<div dir="rtl">

نسخهٔ **release** امضا می‌شود و همان چیزی است که توزیع می‌شود. کلید امضا عمومی است و در
[`.github/signing/`](.github/signing/README.md) قرار دارد؛ `app/build.gradle` آن را از دو متغیر
`LUDASHI_KEYSTORE_PATH` و `LUDASHI_STORE_PASSWORD` می‌خواند. برای ساخت محلی:

```
export LUDASHI_KEYSTORE_PATH="$PWD/.github/signing/upstream.p12"
export LUDASHI_STORE_PASSWORD="$(cat .github/signing/password.txt)"
./gradlew :app:assembleRelease
```

اکشن گیتهاب همین کار را می‌کند: تست‌ها را اجرا می‌کند، `assembleRelease` را می‌سازد، گواهی امضا
را چاپ می‌کند و APK را به‌عنوان artifact با نام `mt5-runner-release` می‌گذارد.

کتابخانه‌های native آماده در `app/src/main/jniLibs` از انتشار رسمی v5-0-h آمده‌اند؛ برای ساخت دوباره از سورس، `-PbuildNative=true` را اضافه کنید.

</div>
