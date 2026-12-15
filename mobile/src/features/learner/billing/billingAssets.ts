/**
 * Bundled static icons and payment method logos for Learner Billing & Subscriptions (/learn/billing).
 * Lives outside src/mock so production builds never depend on mock data modules.
 */
import type { ImageSourcePropType } from 'react-native';

export const BILLING_ASSETS: Readonly<Record<string, ImageSourcePropType>> = {
  airtel: require('@/assets/images/mock/bill-airtel.png') as ImageSourcePropType,
  basic: require('@/assets/images/mock/bill-basic.png') as ImageSourcePropType,
  bolt: require('@/assets/images/mock/bill-bolt.png') as ImageSourcePropType,
  'buy-bootcamp': require('@/assets/images/mock/bill-buy-bootcamp.png') as ImageSourcePropType,
  'buy-credits-2': require('@/assets/images/mock/bill-buy-credits-2.png') as ImageSourcePropType,
  'buy-credits': require('@/assets/images/mock/bill-buy-credits.png') as ImageSourcePropType,
  'buy-paper': require('@/assets/images/mock/bill-buy-paper.png') as ImageSourcePropType,
  'buy-pass': require('@/assets/images/mock/bill-buy-pass.png') as ImageSourcePropType,
  gift: require('@/assets/images/mock/bill-gift.png') as ImageSourcePropType,
  mtn: require('@/assets/images/mock/bill-mtn.png') as ImageSourcePropType,
  premium: require('@/assets/images/mock/bill-premium.png') as ImageSourcePropType,
  pro: require('@/assets/images/mock/bill-pro.png') as ImageSourcePropType,
  trophy: require('@/assets/images/mock/bill-trophy.png') as ImageSourcePropType,
  visa: require('@/assets/images/mock/bill-visa.png') as ImageSourcePropType,
  wallet: require('@/assets/images/mock/bill-wallet.png') as ImageSourcePropType,
};

export function billingAsset(key: string, fallback: string = 'buy-pass'): number {
  return (BILLING_ASSETS[key] ?? BILLING_ASSETS[fallback]) as number;
}

export function methodLogoFor(kind: 'card' | 'mtn' | 'airtel'): number {
  if (kind === 'mtn') return billingAsset('mtn');
  if (kind === 'airtel') return billingAsset('airtel');
  return billingAsset('visa');
}
