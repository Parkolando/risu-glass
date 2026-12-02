import { useColorScheme, useWindowDimensions } from 'react-native';
import { ThemeMode } from '../store/useAppStore';

export interface GlassPalette {
  isDark: boolean;
  canvasGradient: [string, string, string];
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  danger: string;
  success: string;
  // Android & fallback translucent glass surfaces
  surfaceTint: string;
  surfaceElevated: string;
  surfaceBubbleChar: string;
  surfaceBubbleUser: string;
  borderHairline: string;
  borderHighlight: string;
  glassTintIos: string;
}

export const DARK_GLASS_PALETTE: GlassPalette = {
  isDark: true,
  canvasGradient: ['#060B18', '#0D1730', '#131D3A'],
  textPrimary: '#F4F7FF',
  textSecondary: 'rgba(235, 242, 255, 0.76)',
  textMuted: 'rgba(210, 224, 255, 0.48)',
  accent: '#60A5FA',
  accentSoft: 'rgba(96, 165, 250, 0.22)',
  danger: '#FB7185',
  success: '#34D399',
  surfaceTint: 'rgba(255, 255, 255, 0.08)',
  surfaceElevated: 'rgba(22, 32, 58, 0.72)',
  surfaceBubbleChar: 'rgba(255, 255, 255, 0.09)',
  surfaceBubbleUser: 'rgba(59, 130, 246, 0.30)',
  borderHairline: 'rgba(255, 255, 255, 0.16)',
  borderHighlight: 'rgba(255, 255, 255, 0.30)',
  glassTintIos: 'rgba(20, 30, 56, 0.26)',
};

export const LIGHT_GLASS_PALETTE: GlassPalette = {
  isDark: false,
  canvasGradient: ['#EAF1FF', '#F3F7FF', '#E5EEFF'],
  textPrimary: '#0F172A',
  textSecondary: 'rgba(15, 23, 42, 0.72)',
  textMuted: 'rgba(15, 23, 42, 0.46)',
  accent: '#2563EB',
  accentSoft: 'rgba(37, 99, 235, 0.14)',
  danger: '#E11D48',
  success: '#059669',
  surfaceTint: 'rgba(255, 255, 255, 0.62)',
  surfaceElevated: 'rgba(255, 255, 255, 0.78)',
  surfaceBubbleChar: 'rgba(255, 255, 255, 0.74)',
  surfaceBubbleUser: 'rgba(37, 99, 235, 0.16)',
  borderHairline: 'rgba(255, 255, 255, 0.78)',
  borderHighlight: 'rgba(255, 255, 255, 0.95)',
  glassTintIos: 'rgba(255, 255, 255, 0.36)',
};

export function useGlassTheme(mode: ThemeMode): GlassPalette {
  const system = useColorScheme();
  const isDark = mode === 'dark' || (mode === 'system' && system === 'dark');
  return isDark ? DARK_GLASS_PALETTE : LIGHT_GLASS_PALETTE;
}

export function useLayoutMode() {
  const { width, height } = useWindowDimensions();
  // iPad Air 11" (820–1180pt) and iPad Pro 13" M4 (1032–1376pt) enter adaptive split layout
  const isTablet = width >= 768;
  const isWideTablet = width >= 1024;
  return { width, height, isTablet, isWideTablet };
}
