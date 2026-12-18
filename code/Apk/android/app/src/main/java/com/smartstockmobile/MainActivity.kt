package com.smartstockmobile

import android.os.Bundle
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen

import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {
  /**
   * Installs the themed splash screen before creating the React Native activity.
   * @param savedInstanceState Previously saved activity state, if available.
   */
  override fun onCreate(savedInstanceState: Bundle?) {
    installSplashScreen()
    super.onCreate(savedInstanceState)
  }

  /**
   * Identifies the JavaScript component to render for this activity.
   * @return The registered SmartStock root component name.
   */
  override fun getMainComponentName(): String = "SmartStockMobile"

  /**
   * Creates the activity delegate with the configured Fabric flag.
   * @return The React Native delegate for the SmartStock root component.
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)
}
