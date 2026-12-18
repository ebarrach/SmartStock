package com.smartstockmobile

import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Handler
import android.os.Looper
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

class ScannerFeedbackModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  /**
   * Identifies the native scanner feedback module for JavaScript.
   * @return The registered module name.
   */
  override fun getName() = "SmartStockScannerFeedback"
  /**
   * Plays the brief scanner read tone using Android's notification volume.
   */
  @ReactMethod fun beep() {
    // Notification stream respects the user's volume. This tone signals a read,
    // never a successful stock movement. No microphone/audio recording needed.
    Handler(Looper.getMainLooper()).post {
      try {
        val tone = ToneGenerator(AudioManager.STREAM_NOTIFICATION, 55)
        tone.startTone(ToneGenerator.TONE_PROP_BEEP, 80)
        Handler(Looper.getMainLooper()).postDelayed({ tone.release() }, 180)
      } catch (_: RuntimeException) { /* Audio must never block the scan. */ }
    }
  }
}
class ScannerFeedbackPackage : ReactPackage {
  /**
   * Registers SmartStock's scanner feedback module.
   * @param context React Native application context that owns the module.
   * @return The native module exposed to React Native.
   */
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(ScannerFeedbackModule(context))
  /**
   * Reports the view managers supplied by the feedback package.
   * @param context React Native application context supplied by package registration.
   * @return An empty list because this package supplies a native module only.
   */
  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
