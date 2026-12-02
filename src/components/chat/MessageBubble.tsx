import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { ChatMessage } from '../../core/types';
import { GlassPalette } from '../../theme/tokens';
import { GlassSurface } from '../glass/GlassSurface';

interface MessageBubbleProps {
  message: ChatMessage;
  renderedText: string;
  senderName: string;
  backgroundHtml?: string;
  palette: GlassPalette;
  isStreaming?: boolean;
  onSwipe?: (dir: -1 | 1) => void;
  onEdit?: (nextText: string) => void;
  onDelete?: () => void;
}

const HTML_TAG_REGEX = /<(div|style|table|span|img|details|summary|section|article|br|hr|p|b|i|h[1-6]|ul|ol|li|pre|code|blockquote|svg|font|center)\b/i;

function markdownToSimpleHtml(text: string): string {
  // Preserve raw HTML tags while formatting common Markdown constructs around them
  return text
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\n/g, '<br/>');
}

function buildSandboxedDocument(
  bodyHtml: string,
  backgroundHtml: string,
  palette: GlassPalette
): string {
  const textColor = palette.textPrimary;
  const mutedColor = palette.textSecondary;
  const accent = palette.accent;

  return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: transparent !important;
    color: ${textColor};
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", Roboto, sans-serif;
    font-size: 15px;
    line-height: 1.55;
    word-break: break-word;
    overflow: hidden;
  }
  a { color: ${accent}; }
  img { max-width: 100%; height: auto; border-radius: 12px; display: block; margin: 8px 0; }
  blockquote {
    margin: 8px 0;
    padding: 6px 12px;
    border-left: 3px solid ${accent};
    color: ${mutedColor};
  }
  code {
    background: rgba(128,128,128,0.18);
    padding: 2px 5px;
    border-radius: 6px;
    font-size: 13px;
  }
  pre {
    background: rgba(0,0,0,0.28);
    padding: 10px;
    border-radius: 10px;
    overflow-x: auto;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    margin: 8px 0;
  }
  th, td {
    padding: 6px 8px;
    border: 1px solid rgba(150,170,210,0.25);
  }
</style>
${backgroundHtml}
</head>
<body>
<div id="rg-root">${markdownToSimpleHtml(bodyHtml)}</div>
<script>
  function postHeight() {
    var h = Math.ceil(document.getElementById('rg-root').getBoundingClientRect().height);
    window.ReactNativeWebView && window.ReactNativeWebView.postMessage(String(Math.max(24, h + 6)));
  }
  window.addEventListener('load', postHeight);
  setTimeout(postHeight, 60);
  setTimeout(postHeight, 300);
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(postHeight).observe(document.getElementById('rg-root'));
  }
</script>
</body>
</html>`;
}

function renderFormattedNativeText(text: string, palette: GlassPalette) {
  // Lightweight inline bold/italic renderer for ultra-fast 120Hz native scrolling
  const segments = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return (
    <Text style={[styles.bodyText, { color: palette.textPrimary }]} selectable>
      {segments.map((seg, i) => {
        if (seg.startsWith('**') && seg.endsWith('**') && seg.length > 4) {
          return (
            <Text key={i} style={{ fontWeight: '700' }}>
              {seg.slice(2, -2)}
            </Text>
          );
        }
        if (seg.startsWith('*') && seg.endsWith('*') && seg.length > 2) {
          return (
            <Text key={i} style={{ fontStyle: 'italic', color: palette.textSecondary }}>
              {seg.slice(1, -1)}
            </Text>
          );
        }
        if (seg.startsWith('`') && seg.endsWith('`') && seg.length > 2) {
          return (
            <Text
              key={i}
              style={{
                fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
                backgroundColor: palette.accentSoft,
              }}
            >
              {seg.slice(1, -1)}
            </Text>
          );
        }
        return <React.Fragment key={i}>{seg}</React.Fragment>;
      })}
    </Text>
  );
}

export const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  renderedText,
  senderName,
  backgroundHtml = '',
  palette,
  isStreaming = false,
  onSwipe,
  onEdit,
  onDelete,
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.data);
  const [webHeight, setWebHeight] = useState(64);

  const isUser = message.role === 'user';
  const hasHtml = useMemo(
    () => !isStreaming && HTML_TAG_REGEX.test(renderedText),
    [isStreaming, renderedText]
  );

  const htmlDoc = useMemo(() => {
    if (!hasHtml) return '';
    return buildSandboxedDocument(renderedText, backgroundHtml, palette);
  }, [hasHtml, renderedText, backgroundHtml, palette]);

  const swipeCount = message.swipes?.length ?? 0;
  const swipeIndex = (message.swipeIndex ?? 0) + 1;

  return (
    <View style={[styles.wrapper, isUser ? styles.alignEnd : styles.alignStart]}>
      <GlassSurface
        palette={palette}
        borderRadius={20}
        glassStyle={isUser ? 'regular' : 'clear'}
        tintOverride={isUser ? palette.surfaceBubbleUser : palette.surfaceBubbleChar}
        style={styles.bubble}
      >
        <View style={styles.headerRow}>
          <Text style={[styles.sender, { color: isUser ? palette.accent : palette.textSecondary }]}>
            {senderName}
          </Text>
          {!isStreaming && (
            <View style={styles.actions}>
              {swipeCount > 1 && onSwipe && (
                <View style={styles.swipeRow}>
                  <Pressable onPress={() => onSwipe(-1)} hitSlop={8}>
                    <Ionicons name="chevron-back" size={14} color={palette.textMuted} />
                  </Pressable>
                  <Text style={[styles.swipeCount, { color: palette.textMuted }]}>
                    {swipeIndex}/{swipeCount}
                  </Text>
                  <Pressable onPress={() => onSwipe(1)} hitSlop={8}>
                    <Ionicons name="chevron-forward" size={14} color={palette.textMuted} />
                  </Pressable>
                </View>
              )}
              {onEdit && (
                <Pressable
                  onPress={() => {
                    setDraft(message.data);
                    setEditing((e) => !e);
                  }}
                  hitSlop={8}
                  style={styles.iconBtn}
                >
                  <Ionicons name="create-outline" size={14} color={palette.textMuted} />
                </Pressable>
              )}
              {onDelete && (
                <Pressable onPress={onDelete} hitSlop={8} style={styles.iconBtn}>
                  <Ionicons name="trash-outline" size={14} color={palette.textMuted} />
                </Pressable>
              )}
            </View>
          )}
        </View>

        {editing ? (
          <View>
            <TextInput
              multiline
              value={draft}
              onChangeText={setDraft}
              style={[
                styles.editInput,
                { color: palette.textPrimary, borderColor: palette.borderHairline },
              ]}
            />
            <View style={styles.editButtons}>
              <Pressable
                onPress={() => setEditing(false)}
                style={[styles.miniBtn, { borderColor: palette.borderHairline }]}
              >
                <Text style={{ color: palette.textSecondary, fontSize: 12 }}>취소</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  onEdit?.(draft);
                  setEditing(false);
                }}
                style={[styles.miniBtn, { backgroundColor: palette.accentSoft }]}
              >
                <Text style={{ color: palette.accent, fontSize: 12, fontWeight: '600' }}>저장</Text>
              </Pressable>
            </View>
          </View>
        ) : hasHtml && Platform.OS !== 'web' ? (
          <WebView
            originWhitelist={['*']}
            source={{ html: htmlDoc }}
            scrollEnabled={false}
            showsVerticalScrollIndicator={false}
            style={{ height: webHeight, backgroundColor: 'transparent' }}
            containerStyle={{ backgroundColor: 'transparent' }}
            onMessage={(ev) => {
              const h = Number(ev.nativeEvent.data);
              if (Number.isFinite(h) && h > 16) {
                setWebHeight(Math.min(h, 2400));
              }
            }}
          />
        ) : (
          renderFormattedNativeText(
            renderedText || (isStreaming ? '...' : ''),
            palette
          )
        )}
      </GlassSurface>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    marginVertical: 5,
    paddingHorizontal: 14,
  },
  alignStart: {
    alignItems: 'flex-start',
  },
  alignEnd: {
    alignItems: 'flex-end',
  },
  bubble: {
    maxWidth: '92%',
    minWidth: '42%',
    paddingHorizontal: 15,
    paddingVertical: 11,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
    gap: 12,
  },
  sender: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  swipeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  swipeCount: {
    fontSize: 11,
    fontWeight: '600',
  },
  iconBtn: {
    padding: 2,
  },
  bodyText: {
    fontSize: 15,
    lineHeight: 23,
  },
  editInput: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    fontSize: 14,
    minHeight: 80,
    textAlignVertical: 'top',
  },
  editButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 8,
  },
  miniBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
