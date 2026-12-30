import 'dart:async';
import 'dart:io';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';

String? orderFromPush(Map<String, dynamic> data) {
  final id = data['orderId'];
  if (data['type'] != 'new_order' ||
      id is! String ||
      !RegExp(r'^[A-Za-z0-9]{20}$').hasMatch(id)) {
    return null;
  }
  return id;
}

// FCM notification payloads are displayed by the OS in the background.
// Keep the tap until a visible, authenticated panel can consume it.
final orderPush = OrderPush();

class OrderPush extends ChangeNotifier {
  String? pending;
  String? banner;
  FirebaseMessaging? _messaging;
  Future<void>? _startup;
  Future<void>? _deleting;
  final refreshed = StreamController<String>.broadcast();

  Future<void> start() => _startup ??= _init();

  Future<void> _init() async {
    try {
      await Firebase.initializeApp();
      final messaging = FirebaseMessaging.instance;
      _messaging = messaging;
      FirebaseMessaging.onMessageOpenedApp.listen(
        (m) => receive(m.data, tapped: true),
      );
      FirebaseMessaging.onMessage.listen((m) => receive(m.data, tapped: false));
      // The deployed Node Admin SDK 13 supports FCM registration tokens.
      // ignore: deprecated_member_use
      messaging.onTokenRefresh.listen(refreshed.add, onError: (Object _) {});
      final initial = await messaging.getInitialMessage();
      if (initial != null && pending == null) {
        receive(initial.data, tapped: true);
      }
    } catch (_) {
      // Firebase messaging must never block login or the order list.
      _startup = null;
    }
  }

  void receive(Map<String, dynamic> data, {required bool tapped}) {
    final id = orderFromPush(data);
    if (id == null) return;
    if (tapped) {
      pending = id;
      banner = null;
    } else {
      banner = id;
    }
    notifyListeners();
  }

  String? take({required bool active, required bool visible}) {
    if (!active || !visible || pending == null) return null;
    final id = pending;
    pending = null;
    return id;
  }

  Future<String?> authorize() async {
    await start();
    await _deleting;
    final messaging = _messaging;
    if (messaging == null) throw StateError('Messaging unavailable');
    final settings = await messaging.requestPermission(
      alert: true,
      sound: true,
      badge: true,
    );
    if (settings.authorizationStatus != AuthorizationStatus.authorized &&
        settings.authorizationStatus != AuthorizationStatus.provisional) {
      return null;
    }
    if (Platform.isIOS) {
      for (int i = 0; i < 10 && await messaging.getAPNSToken() == null; i++) {
        await Future<void>.delayed(const Duration(milliseconds: 400));
      }
      if (await messaging.getAPNSToken() == null) {
        throw StateError('APNs unavailable');
      }
    }
    // ignore: deprecated_member_use
    final token = await messaging.getToken();
    if (token == null) throw StateError('FCM token unavailable');
    return token;
  }

  void disconnect() {
    banner = null;
    _deleting = _removeToken();
  }

  Future<void> _removeToken() async {
    try {
      // ignore: deprecated_member_use
      await _messaging?.deleteToken().timeout(const Duration(seconds: 5));
    } catch (_) {
      // The panel independently removes this installation from the server.
    }
  }
}
