import 'package:admin/panel.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:webview_flutter/webview_flutter.dart';

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets(
    'bundled dashboard initializes Firebase and shows sign-in on a clean device',
    (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(body: AdminPanel(restoreSession: false)),
        ),
      );
      for (int i = 0; i < 100; i++) {
        await tester.pump(const Duration(milliseconds: 200));
        if (find.byType(CircularProgressIndicator).evaluate().isEmpty) break;
      }
      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(find.byType(FilledButton), findsNothing);
      final web = tester
          .widget<WebViewWidget>(find.byType(WebViewWidget))
          .platform
          .params
          .controller;
      final result = await web.runJavaScriptReturningResult("""
      document.getElementById('login-overlay').style.display === 'flex' &&
      document.getElementById('dashboard').style.display === 'none' &&
      !document.querySelector('a[href="/"]')
    """);
      expect(result.toString(), 'true');
    },
  );
}
