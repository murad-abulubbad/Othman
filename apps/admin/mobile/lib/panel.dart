import 'dart:async';
import 'dart:convert';

import 'order_push.dart';
import 'thumbs.dart';

import 'package:file_selector/file_selector.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';

const origin = 'https://panel.invalid/';

bool allowedNavigation(String url) =>
    url == origin ||
    url.startsWith('$origin#') ||
    url == 'about:blank' ||
    url.startsWith('about:blank#');

class AdminPanel extends StatefulWidget {
  const AdminPanel({super.key, required this.restoreSession});
  final bool restoreSession;
  @override
  State<AdminPanel> createState() => _AdminPanelState();
}

class _AdminPanelState extends State<AdminPanel> {
  WebViewController? controller;
  bool failed = false;
  bool ready = false;
  Timer? timeout;
  int generation = 0;
  bool active = false;
  bool visible = false;
  int session = 0;
  StreamSubscription<String>? refresh;
  String? registeredToken;

  @override
  void initState() {
    super.initState();
    orderPush.addListener(deliver);
    refresh = orderPush.refreshed.stream.listen((token) {
      if (active && registeredToken != null) updateDevice('token', token);
    });
    load();
  }

  @override
  void dispose() {
    generation++;
    session++;
    orderPush.removeListener(deliver);
    refresh?.cancel();
    timeout?.cancel();
    super.dispose();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    visible = TickerMode.valuesOf(context).enabled;
    if (visible) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) deliver();
      });
    }
  }

  void deliver() {
    if (!active || !visible || controller == null) return;
    final tapped = orderPush.take(active: active, visible: visible);
    final id = tapped ?? orderPush.banner;
    if (id == null) return;
    orderPush.banner = null;
    run('window.receiveOrderPush(${jsonEncode(id)}, ${tapped != null})');
  }

  Future<void> run(String script) async {
    try {
      await controller?.runJavaScript(script);
    } on PlatformException {
      // WebView may have been torn down while the app was relocking.
    }
  }

  void updateDevice(String status, [String? token]) {
    if (!mounted || !active) return;
    registeredToken = token;
    run(
      'window.updateOrderDevice(${jsonEncode(status)}, ${jsonEncode(token)})',
    );
  }

  Future<void> deviceEvent(String action) async {
    if (action == 'inactive' || action == 'logout') {
      active = false;
      session++;
      registeredToken = null;
      if (action == 'logout') orderPush.disconnect();
      return;
    }
    if (action == 'active') {
      active = true;
      deliver();
    } else if (action != 'enable' || !active) {
      return;
    }
    final attempt = ++session;
    try {
      final token = await orderPush.authorize();
      if (attempt == session) {
        updateDevice(token == null ? 'denied' : 'token', token);
      }
    } catch (_) {
      if (attempt == session) updateDevice('error');
    }
  }

  Future<List<String>> pickImages(FileSelectorParams params) async {
    const formats = [
      XTypeGroup(
        label: 'صور',
        mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
      ),
    ];
    try {
      if (params.mode == FileSelectorMode.openMultiple) {
        return (await openFiles(acceptedTypeGroups: formats))
            .map((x) => Uri.file(x.path).toString())
            .toList();
      }
      final file = await openFile(acceptedTypeGroups: formats);
      return file == null ? [] : [Uri.file(file.path).toString()];
    } on PlatformException {
      return [];
    }
  }

  Future<void> load() async {
    final current = ++generation;
    active = false;
    session++;
    timeout?.cancel();
    setState(() {
      failed = false;
      ready = false;
      controller = null;
    });
    void fail() {
      if (current != generation || ready) return;
      setState(() => failed = true);
    }

    timeout = Timer(const Duration(seconds: 25), fail);
    try {
      final source = await rootBundle.loadString('assets/panel.html');
      final html = widget.restoreSession
          ? source.replaceFirst('<html ', '<html data-biometric-unlock="true" ')
          : source;
      if (current != generation) return;
      final web = WebViewController();
      await web.setJavaScriptMode(JavaScriptMode.unrestricted);
      await web.setBackgroundColor(const Color(0xff0d1022));
      final platform = web.platform;
      if (platform is AndroidWebViewController) {
        await platform.setAllowFileAccess(false);
        await platform.setAllowContentAccess(false);
        await platform.setOnShowFileSelector(pickImages);
      }
      await web.setNavigationDelegate(
        NavigationDelegate(
          onNavigationRequest: (req) {
            if (allowedNavigation(req.url)) return NavigationDecision.navigate;
            if (req.isMainFrame &&
                RegExp(r'^tel:\+?[0-9]+$').hasMatch(req.url)) {
              unawaited(
                launchUrl(
                  Uri.parse(req.url),
                  mode: LaunchMode.externalApplication,
                ),
              );
            }
            return NavigationDecision.prevent;
          },
          onWebResourceError: (error) {
            if (error.isForMainFrame == true) fail();
          },
        ),
      );
      await web.addJavaScriptChannel(
        'OrderDevice',
        onMessageReceived: (event) {
          if (current == generation) unawaited(deviceEvent(event.message));
        },
      );
      await web.addJavaScriptChannel(
        'Thumb',
        onMessageReceived: (event) async {
          final url = event.message;
          final data = await thumbs.load(url);
          if (!mounted || current != generation) return;
          await run(
            'window.thumbReady(${jsonEncode(url)}, ${jsonEncode(data)})',
          );
        },
      );
      await web.addJavaScriptChannel(
        'CopyText',
        onMessageReceived: (event) {
          if (current != generation) return;
          unawaited(Clipboard.setData(ClipboardData(text: event.message)));
        },
      );
      await web.addJavaScriptChannel(
        'PanelReady',
        onMessageReceived: (event) {
          if (current != generation) return;
          if (event.message == 'error') {
            fail();
            return;
          }
          if (event.message != 'ready') return;
          timeout?.cancel();
          setState(() {
            ready = true;
            failed = false;
          });
        },
      );
      if (current != generation) return;
      setState(() => controller = web);
      // A local document with a stable, non-routable origin for DOM storage.
      await web.loadHtmlString(html, baseUrl: origin);
    } catch (_) {
      fail();
    }
  }

  @override
  Widget build(BuildContext context) {
    final web = controller;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (popped, result) async {
        if (popped || !TickerMode.valuesOf(context).enabled) return;
        if (web != null && await web.canGoBack()) {
          await web.goBack();
        } else {
          await SystemNavigator.pop();
        }
      },
      child: Stack(
        fit: StackFit.expand,
        children: [
          if (web != null) WebViewWidget(key: ObjectKey(web), controller: web),
          if (!ready)
            ColoredBox(
              color: const Color(0xff0d1022),
              child: Center(
                child: failed
                    ? FilledButton(
                        onPressed: load,
                        child: const Text('تعذّر فتح اللوحة، أعد المحاولة'),
                      )
                    : const CircularProgressIndicator(),
              ),
            ),
        ],
      ),
    );
  }
}
