import EmojiPicker, { EmojiStyle, Theme } from "emoji-picker-react";
export default function FullEmojiPicker({ onEmoji }: { onEmoji: (value: string) => void }) {
  return <EmojiPicker width="100%" height={380} emojiStyle={EmojiStyle.NATIVE} theme={Theme.AUTO} onEmojiClick={selection => onEmoji(selection.emoji)} previewConfig={{ showPreview: false }} />;
}