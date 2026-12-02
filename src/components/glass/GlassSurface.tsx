import { BlurView } from 'expo-blur';
import {
  GlassContainer,
  GlassStyle,
  GlassView,
  isLiquidGlassAvailable,
} from 'expo-glass-effect';
import React from 'react';
import { Platform, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { GlassPalette } from '../../theme/tokens';

function detectNativeLiquidGlass(): boolean {
  if (Platform.OS !== 'ios') return false;
  try {
    return Boolean(isLiquidGlassAvailable());
  } catch {
    return false;
  }
}

const HAS_NATIVE_LIQUID_GLASS = detectNativeLiquidGlass();

export interface GlassSurfaceProps {
  children: React.ReactNode;
  palette: GlassPalette;
  style?: StyleProp<ViewStyle>;
  borderRadius?: number;
  glassStyle?: GlassStyle;
  interactive?: boolean;
  elevated?: boolean;
  blurIntensity?: number;
  tintOverride?: string;
}

/**
 * Unified Liquid Glass surface:
 * - iOS 26 / iPadOS 26: renders Apple's native UIGlassEffect via expo-glass-effect.
 * - Android & fallback: renders clean translucent / frosted blur glass without heavy refraction shaders.
 */
export const GlassSurface: React.FC<GlassSurfaceProps> = ({
  children,
  palette,
  style,
  borderRadius = 22,
  glassStyle = 'regular',
  interactive = false,
  elevated = false,
  blurIntensity = 36,
  tintOverride,
}) => {
  if (HAS_NATIVE_LIQUID_GLASS) {
    return (
      <GlassView
        glassEffectStyle={glassStyle}
        isInteractive={interactive}
        colorScheme={palette.isDark ? 'dark' : 'light'}
        tintColor={tintOverride ?? palette.glassTintIos}
        style={[
          styles.base,
          {
            borderRadius,
            borderColor: palette.borderHairline,
          },
          style,
        ]}
      >
        {children}
      </GlassView>
    );
  }

  const backgroundColor =
    tintOverride ?? (elevated ? palette.surfaceElevated : palette.surfaceTint);

  return (
    <View
      style={[
        styles.base,
        styles.fallbackBorder,
        {
          borderRadius,
          borderColor: palette.borderHairline,
          backgroundColor,
        },
        elevated && styles.elevatedShadow,
        style,
      ]}
    >
      {Platform.OS !== 'web' && (
        <BlurView
          intensity={blurIntensity}
          tint={palette.isDark ? 'dark' : 'light'}
          style={[StyleSheet.absoluteFill, { borderRadius }]}
        />
      )}
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: palette.borderHighlight,
          },
        ]}
      />
      {children}
    </View>
  );
};

export interface GlassGroupProps {
  children: React.ReactNode;
  spacing?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Wraps sibling Liquid Glass elements so they fluidly merge on iOS 26 / iPadOS 26.
 */
export const GlassGroup: React.FC<GlassGroupProps> = ({ children, spacing = 10, style }) => {
  if (HAS_NATIVE_LIQUID_GLASS) {
    return (
      <GlassContainer spacing={spacing} style={style}>
        {children}
      </GlassContainer>
    );
  }
  return <View style={style}>{children}</View>;
};

export const isNativeLiquidGlass = HAS_NATIVE_LIQUID_GLASS;

const styles = StyleSheet.create({
  base: {
    overflow: 'hidden',
  },
  fallbackBorder: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  elevatedShadow: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 20,
    elevation: 8,
  },
});
