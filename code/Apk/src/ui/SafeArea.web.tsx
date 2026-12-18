import React from 'react';
export { View as SafeAreaView } from 'react-native';
/**
 * Provides the browser equivalent of the native safe-area wrapper.
 * @param props.children - Content rendered inside the wrapper.
 * @returns The unchanged child elements.
 */
export function SafeAreaProvider({ children }: React.PropsWithChildren) {
  return <>{children}</>;
}
