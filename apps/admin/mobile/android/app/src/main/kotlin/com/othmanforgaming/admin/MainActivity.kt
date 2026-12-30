package com.othmanforgaming.admin

import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Bundle
import android.view.WindowManager
import io.flutter.embedding.android.FlutterFragmentActivity

class MainActivity : FlutterFragmentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val orders = NotificationChannel(
            "new_orders", "الطلبات الجديدة", NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "إشعار عند وصول طلب من المتجر"
            enableVibration(true)
        }
        getSystemService(NotificationManager::class.java).createNotificationChannel(orders)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }
}
