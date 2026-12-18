import React from 'react';
import { Message } from '../ui/components';
/**
 * Displays browser guidance for the Android-only scanner preview.
 * @param _props - Preview properties accepted by the shared scanner interface.
 * @returns Message explaining camera availability.
 */
export function CameraPreview(_props: {
  active: boolean;
  onCodes: (values: string[]) => void;
}) {
  return (
    <Message text="Le scanner caméra natif est disponible dans l’application Android. La cible web conserve les autres fonctionnalités." />
  );
}
