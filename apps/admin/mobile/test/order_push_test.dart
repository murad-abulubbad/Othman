import 'package:admin/order_push.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  const id = '0AbcdEF123456789qwER';
  const data = {'type': 'new_order', 'orderId': id};
  test('notification waits for the login and for an unlocked app', () {
    final push = OrderPush();
    push.receive(data, tapped: true);
    expect(push.take(active: false, visible: true), isNull);
    expect(push.take(active: true, visible: false), isNull);
    expect(push.take(active: true, visible: true), id);
    expect(push.take(active: true, visible: true), isNull);
    push.dispose();
  });
  test('foreground delivery never opens the order automatically', () {
    final push = OrderPush();
    push.receive(data, tapped: false);
    expect(push.banner, id);
    expect(push.take(active: true, visible: true), isNull);
    push.dispose();
  });
  test('ignores unrelated or malformed messages', () {
    expect(orderFromPush({}), isNull);
    expect(orderFromPush({...data, 'type': 'promo'}), isNull);
    expect(orderFromPush({...data, 'orderId': 'bad/id'}), isNull);
    expect(orderFromPush({...data, 'orderId': 12}), isNull);
  });
}
