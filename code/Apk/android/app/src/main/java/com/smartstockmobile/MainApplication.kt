package com.smartstockmobile

import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.ReactNativeHost
import com.facebook.react.ReactPackage
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.facebook.react.defaults.DefaultReactNativeHost

class MainApplication : Application(), ReactApplication {

  override val reactNativeHost: ReactNativeHost =
      object : DefaultReactNativeHost(this) {
        /**
         * Registers React Native modules, including the manual scanner feedback module.
         * @return Autolinked packages plus SmartStock's scanner feedback package.
         */
        override fun getPackages(): List<ReactPackage> =
            PackageList(this).packages.apply {
              // Packages that cannot be autolinked yet can be added manually here, for example:
              // add(MyReactNativePackage())
              add(ScannerFeedbackPackage())
            }

        /**
         * Identifies the JavaScript entry point for Metro.
         * @return The application entry module name.
         */
        override fun getJSMainModuleName(): String = "index"

        /**
         * Reports whether development support is available.
         * @return Whether this is a debug build.
         */
        override fun getUseDeveloperSupport(): Boolean = BuildConfig.DEBUG

        override val isNewArchEnabled: Boolean = BuildConfig.IS_NEW_ARCHITECTURE_ENABLED
        override val isHermesEnabled: Boolean = BuildConfig.IS_HERMES_ENABLED
      }

  override val reactHost: ReactHost
    get() = getDefaultReactHost(applicationContext, reactNativeHost)

  /**
   * Initializes React Native and installs the HTTP policy for application networking.
   */
  override fun onCreate() {
    super.onCreate()
    com.facebook.react.modules.network.OkHttpClientProvider.setOkHttpClientFactory(LocalHttpClientFactory())
    loadReactNative(this)
  }
}
