import 'dart:async';

import 'package:flutter/services.dart';
import 'package:local_auth/local_auth.dart';
import 'package:material_ui/material_ui.dart';

import 'panel.dart';
import 'order_push.dart';

const background = Color(0xff0d1022);

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  unawaited(orderPush.start());
  runApp(
    MaterialApp(
      debugShowCheckedModeBanner: false,
      title: 'إدارة عثمان للألعاب',
      theme: ThemeData.dark().copyWith(scaffoldBackgroundColor: background),
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: LockGate(
          authenticate: authenticateOwner,
          panelBuilder: (restore) => AdminPanel(restoreSession: restore),
        ),
      ),
    ),
  );
}

Future<bool> authenticateOwner() => LocalAuthentication().authenticate(
  localizedReason: 'تحقّق من هويتك لفتح لوحة إدارة عثمان للألعاب',
  biometricOnly: true,
);

class LockGate extends StatefulWidget {
  const LockGate({
    super.key,
    required this.authenticate,
    required this.panelBuilder,
  });
  final Future<bool> Function() authenticate;
  final Widget Function(bool restoreSession) panelBuilder;
  @override
  State<LockGate> createState() => _LockGateState();
}

class _LockGateState extends State<LockGate> with WidgetsBindingObserver {
  Widget? panel;
  bool promptPending = true;
  bool unlocked = false;
  bool busy = false;
  bool visible = true;
  int generation = 0;
  String? error;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    visible =
        WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed;
    WidgetsBinding.instance.addPostFrameCallback((_) => requestUnlock());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    setState(() {
      visible = state == AppLifecycleState.resumed;
      // System biometric prompts can briefly make the app inactive.
      if (state == AppLifecycleState.hidden ||
          state == AppLifecycleState.paused ||
          state == AppLifecycleState.detached) {
        if (unlocked) promptPending = true;
        unlocked = false;
        generation++;
      }
    });
    requestUnlock();
  }

  void requestUnlock() {
    if (mounted && promptPending && visible && !busy) {
      promptPending = false;
      unawaited(unlock());
    }
  }

  Widget freshLogin() =>
      KeyedSubtree(key: UniqueKey(), child: widget.panelBuilder(false));

  // Never expose a previous WebView or its persisted Firebase session here.
  void usePassword() {
    if (busy || !visible) return;
    setState(() {
      panel = freshLogin();
      unlocked = true;
      error = null;
    });
  }

  Future<void> unlock() async {
    if (busy || !visible) return;
    final attempt = generation;
    setState(() {
      busy = true;
      error = null;
    });
    var success = false;
    var passwordOnly = false;
    String? message;
    try {
      success = await widget.authenticate();
      if (!success) message = 'لم يتم التحقق. حاول مرة أخرى.';
    } on LocalAuthException catch (e) {
      passwordOnly = switch (e.code) {
        LocalAuthExceptionCode.noBiometricsEnrolled ||
        LocalAuthExceptionCode.noCredentialsSet ||
        LocalAuthExceptionCode.noBiometricHardware ||
        LocalAuthExceptionCode.biometricLockout ||
        LocalAuthExceptionCode.temporaryLockout => true,
        _ => false,
      };
      message =
          'لم يكتمل التحقق. جرّب البصمة مرة أخرى أو استخدم بريدك الإلكتروني.';
    } on PlatformException {
      passwordOnly = true;
    } finally {
      if (mounted) {
        setState(() {
          busy = false;
          unlocked = success && attempt == generation;
          if (unlocked) panel ??= widget.panelBuilder(true);
          if (passwordOnly && attempt == generation) {
            panel = freshLogin();
            unlocked = true;
          }
          error = message;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final locked = !unlocked || !visible;
    return Scaffold(
      body: SafeArea(
        child: Stack(
          fit: StackFit.expand,
          children: [
            if (panel != null)
              ExcludeFocus(
                excluding: locked,
                child: TickerMode(
                  enabled: !locked,
                  child: Offstage(offstage: locked, child: panel!),
                ),
              ),
            if (locked)
              ColoredBox(
                color: background,
                child: Center(
                  child: SingleChildScrollView(
                    padding: const EdgeInsets.all(28),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        ClipRRect(
                          borderRadius: BorderRadius.circular(22),
                          child: Image.asset(
                            'assets/brand.png',
                            width: 96,
                            height: 96,
                          ),
                        ),
                        const SizedBox(height: 24),
                        const Text(
                          'إدارة عثمان للألعاب',
                          style: TextStyle(
                            fontSize: 25,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                        const SizedBox(height: 12),
                        Text(
                          error ??
                              'استخدم بصمة الإصبع أو الوجه لفتح لوحة الإدارة',
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            fontSize: 16,
                            height: 1.7,
                            color: error == null
                                ? const Color(0xffbfc9df)
                                : const Color(0xffff8c9f),
                          ),
                        ),
                        const SizedBox(height: 28),
                        FilledButton.icon(
                          onPressed: busy ? null : unlock,
                          style: FilledButton.styleFrom(
                            backgroundColor: const Color(0xff176be5),
                            foregroundColor: Colors.white,
                            minimumSize: const Size(220, 54),
                          ),
                          icon: const Icon(Icons.fingerprint, size: 28),
                          label: Text(
                            busy ? 'جارٍ التحقق…' : 'إعادة المحاولة بالبصمة',
                          ),
                        ),
                        const SizedBox(height: 12),
                        TextButton.icon(
                          onPressed: busy ? null : usePassword,
                          icon: const Icon(Icons.mail_outline),
                          label: const Text(
                            'الدخول بالبريد الإلكتروني وكلمة المرور',
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
