import { NativeModules, Platform } from 'react-native';
/**
 * Plays the Android feedback tone after decoding a code.
 */
export function playReadTone() {
  if (Platform.OS === 'android')
    NativeModules.SmartStockScannerFeedback?.beep?.();
}
