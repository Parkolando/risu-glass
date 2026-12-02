import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React from 'react';
import {
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  ViewStyle,
} from 'react-native';
import { GlassPalette } from '../../theme/tokens';
import { GlassSurface } from './GlassSurface';

export interface GlassButtonProps {
  label?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  palette: GlassPalette;
  variant?: 'default' | 'accent' | 'danger';
  size?: 'sm' | 'md';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const GlassButton: React.FC<GlassButtonProps> = ({
  label,
  icon,
  onPress,
  palette,
  variant = 'default',
  size = 'md',
  disabled = false,
  style,
}) => {
  const handlePress = () => {
    if (disabled) return;
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    onPress();
  };

  const tintOverride =
    variant === 'accent'
      ? palette.accentSoft
      : variant === 'danger'
      ? 'rgba(244, 63, 94, 0.20)'
      : undefined;

  const contentColor =
    variant === 'accent'
      ? palette.accent
      : variant === 'danger'
      ? palette.danger
      : palette.textPrimary;

  const isCircle = !label && Boolean(icon);
  const padV = size === 'sm' ? 7 : 10;
  const padH = isCircle ? padV : size === 'sm' ? 12 : 16;

  return (
    <Pressable
      onPress={handlePress}
      disabled={disabled}
      style={({ pressed }) => [
        { opacity: disabled ? 0.45 : pressed ? 0.78 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] },
        style,
      ]}
    >
      <GlassSurface
        palette={palette}
        borderRadius={999}
        interactive
        glassStyle="regular"
        tintOverride={tintOverride}
        style={[
          styles.inner,
          { paddingVertical: padV, paddingHorizontal: padH },
        ]}
      >
        {icon && (
          <Ionicons
            name={icon}
            size={size === 'sm' ? 16 : 18}
            color={contentColor}
            style={label ? styles.iconSpacing : undefined}
          />
        )}
        {label ? (
          <Text
            style={[
              styles.label,
              {
                color: contentColor,
                fontSize: size === 'sm' ? 13 : 14,
              },
            ]}
            numberOfLines={1}
          >
            {label}
          </Text>
        ) : null}
      </GlassSurface>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconSpacing: {
    marginRight: 6,
  },
  label: {
    fontWeight: '600',
    letterSpacing: -0.2,
  },
});
