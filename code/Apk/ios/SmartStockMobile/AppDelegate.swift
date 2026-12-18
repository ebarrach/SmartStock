import UIKit
import React
import React_RCTAppDelegate
import ReactAppDependencyProvider

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
  var window: UIWindow?

  var reactNativeDelegate: ReactNativeDelegate?
  var reactNativeFactory: RCTReactNativeFactory?

  /**
   * Creates the React Native factory and starts SmartStock in its application window.
   * - Parameter application: The notifying iOS application.
   * - Parameter launchOptions: Optional launch parameters passed to React Native.
   * - Returns: Whether launch handled the requested startup.
   */
  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    let delegate = ReactNativeDelegate()
    let factory = RCTReactNativeFactory(delegate: delegate)
    delegate.dependencyProvider = RCTAppDependencyProvider()

    reactNativeDelegate = delegate
    reactNativeFactory = factory

    window = UIWindow(frame: UIScreen.main.bounds)

    factory.startReactNative(
      withModuleName: "SmartStockMobile",
      in: window,
      launchOptions: launchOptions
    )

    return true
  }
}

class ReactNativeDelegate: RCTDefaultReactNativeFactoryDelegate {
  /**
   * Resolves the JavaScript source used by the React Native bridge.
   * - Parameter bridge: React Native bridge requesting the JavaScript source.
   * - Returns: Metro or embedded bundle URL when available.
   */
  override func sourceURL(for bridge: RCTBridge) -> URL? {
    self.bundleURL()
  }

  /**
   * Selects the Metro bundle in debug builds and the packaged bundle in release builds.
   * - Returns: URL of the appropriate JavaScript bundle, if present.
   */
  override func bundleURL() -> URL? {
#if DEBUG
    RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
#else
    Bundle.main.url(forResource: "main", withExtension: "jsbundle")
#endif
  }
}
