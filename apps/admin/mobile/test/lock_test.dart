import 'dart:async';

import 'package:admin/main.dart';
import 'package:admin/panel.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:local_auth/local_auth.dart';

void main() {
  final binding = TestWidgetsFlutterBinding.ensureInitialized();
  setUp(
    () => binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed),
  );
  const secret = Text('admin content');
  Widget app(Future<bool> Function() authenticate) => MaterialApp(
    home: LockGate(
      authenticate: authenticate,
      panelBuilder: (restore) => restore ? secret : const Text("email login"),
    ),
  );
  Future<void> background(WidgetTester tester) async {
    for (final state in [
      AppLifecycleState.inactive,
      AppLifecycleState.hidden,
      AppLifecycleState.paused,
      AppLifecycleState.hidden,
      AppLifecycleState.inactive,
      AppLifecycleState.resumed,
    ]) {
      tester.binding.handleAppLifecycleStateChanged(state);
      await tester.pump();
    }
  }

  testWidgets('automatic biometric prompt on launch and resume', (
    tester,
  ) async {
    var count = 0;
    await tester.pumpWidget(
      app(() async {
        count++;
        return true;
      }),
    );
    await tester.pumpAndSettle();
    expect(count, 1);
    expect(find.text('admin content'), findsOneWidget);
    await background(tester);
    await tester.pumpAndSettle();
    expect(count, 2);
    expect(find.text('admin content'), findsOneWidget);
  });

  testWidgets('cancelling allows retry without opening the panel', (
    tester,
  ) async {
    var count = 0;
    await tester.pumpWidget(app(() async => ++count > 1));
    await tester.pumpAndSettle();
    expect(count, 1);
    expect(find.text('admin content', skipOffstage: false), findsNothing);
    await tester.tap(find.text('إعادة المحاولة بالبصمة'));
    await tester.pumpAndSettle();
    expect(find.text('admin content'), findsOneWidget);
  });

  testWidgets('email option discards an existing admin view', (tester) async {
    var count = 0;
    await tester.pumpWidget(app(() async => ++count == 1));
    await tester.pumpAndSettle();
    expect(find.text('admin content'), findsOneWidget);
    await background(tester);
    await tester.pumpAndSettle();
    expect(find.text('admin content'), findsNothing);
    await tester.tap(find.text('الدخول بالبريد الإلكتروني وكلمة المرور'));
    await tester.pumpAndSettle();
    expect(find.text('admin content', skipOffstage: false), findsNothing);
    expect(find.text('email login'), findsOneWidget);
  });

  testWidgets('rejects stale success after background', (tester) async {
    final response = Completer<bool>();
    await tester.pumpWidget(app(() => response.future));
    await background(tester);
    response.complete(true);
    await tester.pumpAndSettle();
    expect(find.text('admin content', skipOffstage: false), findsNothing);
  });

  testWidgets('no biometrics automatically shows fresh email login', (
    tester,
  ) async {
    await tester.pumpWidget(
      app(
        () async => throw const LocalAuthException(
          code: LocalAuthExceptionCode.noBiometricsEnrolled,
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('email login'), findsOneWidget);
    expect(find.text('admin content', skipOffstage: false), findsNothing);
  });
  test('local document and hash navigation only', () {
    expect(allowedNavigation('$origin#orders'), isTrue);
    for (final url in [
      'https://othmanforgaming.web.app/admin',
      'https://panel.invalid.attacker.test/',
      'file:///etc/',
      'javascript:alert(1)',
    ]) {
      expect(allowedNavigation(url), isFalse);
    }
  });
}
