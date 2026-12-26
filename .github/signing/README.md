<div dir="rtl">

# کلید امضای نسخهٔ ریلیز — عمومی

نسخهٔ release برنامه با این کلید امضا می‌شود. کلید **عمومی** است: در مخزن هست، رمزش هم اینجاست،
و هر کسی می‌تواند امضای APK را بررسی کند.

| چیز | مقدار |
|---|---|
| فایل | `upstream.p12` (PKCS12) |
| نام کلید (alias) | `upstream` |
| رمز | `password.txt` |
| گواهی | `CN=Winlator Ludashi Upstream, O=MT5 Runner`، RSA 3072، تا سال ۲۰۵۴ |
| اثر انگشت SHA-256 | `5c0adf4cd26cd8e8afdca459d48f01ce83afdb7deebc2ac5e77221ea231e1bd9` |

`app/build.gradle` همان `signingConfigs.upstream` را می‌خواند؛ اکشن گیتهاب فقط این دو متغیر را
تنظیم می‌کند:

```
LUDASHI_KEYSTORE_PATH=<مسیر فایل p12>
LUDASHI_STORE_PASSWORD=<رمز>
```

## امضا را چطور ببینم

```
keytool -printcert -jarfile app-release.apk
```

باید همان گواهی بالا را نشان دهد.

## چرا عمومی

یک کلید عمومی یعنی هر نسخهٔ ساخته‌شده با همان امضا ساخته می‌شود، پس به‌روزرسانی روی نسخهٔ قبلی
نصب می‌شود و کسی که می‌خواهد می‌تواند مطابقتش را ببرد. بهایش این است که هر کسی می‌تواند با این
کلید امضا کند؛ برای یک برنامهٔ متن‌باز همین انتخاب درست است. اگر روزی خواستید کلید را خصوصی
کنید، همین دو فایل را با کلید خودتان عوض کنید و `password.txt` را از مخزن بردارید.

**توجه:** اگر نسخهٔ قبلی برنامه با کلید دیگری امضا شده باشد، اندروید اجازهٔ نصب رویش را نمی‌دهد؛
باید اول حذفش کنید.

</div>

---

## The public release key

The release build of the app is signed with this key, and the key is public on purpose: it is in
the repository, its password is in `password.txt`, and anybody can check the signature of an APK
against it. That way every build carries the same signature, so one release installs over the last,
and anyone can verify what they installed.

`app/build.gradle` already reads `signingConfigs.upstream` from these two environment variables,
which the GitHub Actions workflow sets:

```
LUDASHI_KEYSTORE_PATH=<path to the .p12>
LUDASHI_STORE_PASSWORD=<password>
```

Check a build with `keytool -printcert -jarfile app-release.apk`; it must show the certificate
above. The cost of a public key is that anyone can sign with it — the right trade for an open
project. To make it private later, replace these two files with your own key and take
`password.txt` out of the repository.

An APK signed with a different key will not install over an older one; uninstall the old app first.
