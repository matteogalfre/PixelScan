import { requireNativeModule, requireNativeView } from 'expo';
import type { Ref } from 'react';
import type { NativeSyntheticEvent, ViewProps } from 'react-native';

/** Coins normalisés (0..1) : haut-gauche, haut-droit, bas-droit, bas-gauche. */
export type Coins = [number, number, number, number, number, number, number, number];

export type Detection = { found: boolean; stable: boolean; waiting?: boolean; capturing?: boolean; error?: string };
export type Prise = {
  uri?: string;
  width?: number;
  height?: number;
  corners?: Coins;
  detected?: boolean;
  auto?: boolean;
  error?: string;
};

export type ScannerViewRef = { capture(): Promise<void> };

type Props = ViewProps & {
  ref?: Ref<ScannerViewRef>;
  torch?: boolean;
  autoCapture?: boolean;
  onDetection?: (e: NativeSyntheticEvent<Detection>) => void;
  onCapture?: (e: NativeSyntheticEvent<Prise>) => void;
};

type ScannerNative = {
  requestPermission(): Promise<{ granted: boolean; canAskAgain: boolean }>;
  warp(uri: string, corners: Coins): Promise<{ uri: string; width: number; height: number }>;
};

export const Scanner = requireNativeModule<ScannerNative>('Scanner');
export const ScannerView = requireNativeView<Props>('Scanner');
