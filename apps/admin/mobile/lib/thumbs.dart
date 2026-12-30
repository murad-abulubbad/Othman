import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:image/image.dart' as img;

// Catalog photos are up to 1920 px wide, and a list of them exhausts the
// memory of a phone. Lists use a small copy that stays on the device.
// 640 covers a two-column card on a 3x screen without looking soft.
const thumbSize = 640;
const _maxBytes = 15 * 1024 * 1024;
const _parallel = 3;

bool allowedPhoto(String url) {
  final uri = Uri.tryParse(url);
  return uri != null &&
      uri.scheme == 'https' &&
      uri.host == 'firebasestorage.googleapis.com';
}

// JPEG has no transparency, so transparent photos go on the card color #1c213e.
// The pixels arrive as RGBA with the color already multiplied by the alpha.
Uint8List encodePhoto((Uint8List, int, int) photo) {
  final (pixels, width, height) = photo;
  for (var i = 0; i < pixels.length; i += 4) {
    final rest = 255 - pixels[i + 3];
    if (rest == 0) continue;
    pixels[i] += 0x1c * rest ~/ 255;
    pixels[i + 1] += 0x21 * rest ~/ 255;
    pixels[i + 2] += 0x3e * rest ~/ 255;
    pixels[i + 3] = 255;
  }
  return img.encodeJpg(
    img.Image.fromBytes(
      width: width,
      height: height,
      bytes: pixels.buffer,
      numChannels: 4,
    ),
    quality: 85,
  );
}

final thumbs = Thumbs();

class Thumbs {
  final _client = HttpClient()..connectionTimeout = const Duration(seconds: 10);
  final _waiting = <Completer<void>>[];
  int _running = 0;

  /// The small copy as base64 JPEG, or null when the original must be used.
  Future<String?> load(String url) async {
    if (!allowedPhoto(url)) return null;
    if (_running >= _parallel) {
      final turn = Completer<void>();
      _waiting.add(turn);
      await turn.future;
    } else {
      _running++;
    }
    try {
      final file = File(
        '${Directory.systemTemp.path}/ofg-photos/${_name(url)}.jpg',
      );
      if (await file.exists()) return base64Encode(await file.readAsBytes());
      final small = await _shrink(await _download(url));
      try {
        await file.parent.create(recursive: true);
        final part = File('${file.path}.part');
        await part.writeAsBytes(small);
        await part.rename(file.path);
      } on FileSystemException {
        // A full disk only costs the next download.
      }
      return base64Encode(small);
    } catch (_) {
      return null;
    } finally {
      // Hand the slot to the next request, or free it.
      if (_waiting.isEmpty) {
        _running--;
      } else {
        _waiting.removeAt(0).complete();
      }
    }
  }

  Future<Uint8List> _download(String url) async {
    final request = await _client.getUrl(Uri.parse(url));
    final response = await request.close().timeout(const Duration(seconds: 20));
    if (response.statusCode != 200 || response.contentLength > _maxBytes) {
      unawaited(response.listen(null).cancel());
      throw const HttpException('Photo unavailable');
    }
    return consolidateHttpClientResponseBytes(
      response,
    ).timeout(const Duration(seconds: 30));
  }

  Future<Uint8List> _shrink(Uint8List bytes) async {
    final codec = await ui.instantiateImageCodecWithSize(
      await ui.ImmutableBuffer.fromUint8List(bytes),
      getTargetSize: (width, height) {
        final scale = thumbSize / math.min(width, height);
        if (scale >= 1) return const ui.TargetImageSize();
        return ui.TargetImageSize(
          width: (width * scale).round(),
          height: (height * scale).round(),
        );
      },
    );
    final image = (await codec.getNextFrame()).image;
    try {
      final data = await image.toByteData();
      return await compute(encodePhoto, (
        data!.buffer.asUint8List(),
        image.width,
        image.height,
      ));
    } finally {
      image.dispose();
      codec.dispose();
    }
  }

  // FNV-1a. Uploads never reuse a URL, so a copy never becomes outdated.
  String _name(String url) {
    var hash = 0xcbf29ce484222325;
    for (final byte in utf8.encode(url)) {
      hash = (hash ^ byte) * 0x100000001b3;
    }
    return hash.toUnsigned(64).toRadixString(16);
  }
}
