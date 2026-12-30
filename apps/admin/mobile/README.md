# تطبيق الإدارة

جهّز لوحة الإدارة المحلية من هذا المجلد قبل البناء. أعد أمر التجميع بعد أي تعديل لملفات اللوحة أو معرّفات الإدارة أو الشعار.

```sh
npm ci --prefix panel
npm --prefix panel run build
flutter pub get
flutter analyze
flutter test
```

لا تضع ملف `assets/panel.html` في مجلد استضافة المتجر. يجمعه السكربت مع مكتبات Firebase ويتحقق من خلوه من تحميل نصوص تنفيذية خارجية. يستخدم التطبيق اتصال الإنترنت للدخول والبيانات والصور والخطوط.

## آيفون

اختبر على محاكي خالٍ من جلسات تسجيل الدخول باستخدام `flutter test integration_test/panel_test.dart -d DEVICE_ID`، ثم شغّل `flutter run -d DEVICE_ID` من مجلد التطبيق. لا تشغّل بناء أندرويد بالتزامن مع اختبارات الآيفون في المجلد نفسه.

للتوزيع عبر TestFlight افتح `ios/Runner.xcworkspace` في Xcode واختر فريق Apple Developer المخوّل في Signing & Capabilities. ابنِ نسخة موقّعة باستخدام `flutter build ipa --release` وارفعها عبر App Store Connect ثم ادعُ المختبِر. نسخة المحاكي والبناء غير الموقّع غير صالحين للتثبيت على هاتف آخر.

## اختبارات الصلاحيات

من جذر المستودع وبعد تثبيت اعتماديات functions وpanel استخدم Firebase CLI مع Java 25.

```sh
firebase emulators:exec --only firestore,storage --project demo-othman-admin "node apps/admin/mobile/panel/access.test.mjs"
```
