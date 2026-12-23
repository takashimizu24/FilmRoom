"use client";

import { useTx } from "@/components/LangContext";
import { useState, useRef } from "react";
import type { Block } from "@/lib/types";
import TagAutocomplete from "./TagAutocomplete";
import { CrossIcon, TagChip } from "./PostFields";
import MediaPicker, { type MediaItem } from "./MediaPicker";

type TagSuggestion = { name: string; color?: string | null };

function TimeInput({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const tx = useTx();
  const hours = Math.floor(value / 3600);
  const min = Math.floor((value % 3600) / 60);
  const sec = value % 60;
  const set = (h: number, m: number, s: number) => onChange(Math.max(0, h * 3600 + m * 60 + s));
  const fieldClass =
    "fr-in is-sm is-time";
  return (
    <div className="flex items-center gap-1">
      <span className="fr-tlab">{label}</span>
      <input
        type="number"
        min={0}
        value={hours}
        onChange={(e) => set(Number(e.target.value) || 0, min, sec)}
        className={fieldClass}
        placeholder={tx("時", "hr")}
        aria-label={tx(`${label}（時）`, `${label} hours`)}
      />
      <span className="fr-tsep">:</span>
      <input
        type="number"
        min={0}
        max={59}
        value={min}
        onChange={(e) => set(hours, Number(e.target.value) || 0, sec)}
        className={fieldClass}
        placeholder={tx("分", "min")}
        aria-label={tx(`${label}（分）`, `${label} minutes`)}
      />
      <span className="fr-tsep">:</span>
      <input
        type="number"
        min={0}
        max={59}
        value={sec}
        onChange={(e) => set(hours, min, Number(e.target.value) || 0)}
        className={fieldClass}
        placeholder={tx("秒", "sec")}
        aria-label={tx(`${label}（秒）`, `${label} seconds`)}
      />
    </div>
  );
}

function MediaTags({
  tags,
  onChange,
  suggestions,
}: {
  tags: string[];
  onChange: (tags: string[]) => void;
  suggestions: TagSuggestion[];
}) {
  const tx = useTx();
  return (
    <div className="mt-2">
      <TagAutocomplete
        onAdd={(name) => {
          if (!tags.includes(name)) onChange([...tags, name]);
        }}
        suggestions={suggestions}
        existing={tags}
        placeholder={tx("この素材のタグ", "Tag this item")}
        size="sm"
      />
      {tags.length > 0 && (
        <div className="fr-picks">
          {tags.map((tag) => (
            <TagChip key={tag} name={tag} onRemove={() => onChange(tags.filter((t) => t !== tag))} />
          ))}
        </div>
      )}
    </div>
  );
}

function formatTime(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const mm = h > 0 ? m.toString().padStart(2, "0") : `${m}`;
  return h > 0
    ? `${h}:${mm}:${s.toString().padStart(2, "0")}`
    : `${mm}:${s.toString().padStart(2, "0")}`;
}

// Internal label for the media, hidden in the post but shown in the Reuse picker.
function CaptionInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const tx = useTx();
  return (
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={tx("メモ（再利用で選ぶときだけ表示）", "Caption (only shown when reusing)")}
      className="fr-in is-sm mt-2"
    />
  );
}

const BLOCK_NAME: Record<Block["type"], string> = { text: "Text", image: "Image", video: "Video", youtube: "YouTube", carousel: "Carousel" };

export default function BlockEditor({
  blocks,
  onChange,
  tagSuggestions = [],
  mediaLibrary = [],
}: {
  blocks: Block[];
  onChange: (blocks: Block[]) => void;
  tagSuggestions?: TagSuggestion[];
  mediaLibrary?: MediaItem[];
}) {
  const tx = useTx();
  const [uploading, setUploading] = useState<number | null>(null);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null); // "Uploading 2 of 5…"
  const [conversionNotice, setConversionNotice] = useState(false); // a .MOV was uploaded
  // Uploads are slow, and the user keeps editing (typing in a text block) while
  // one runs. Handlers that resume after an `await` must not rebuild the list
  // from the `blocks` prop they captured before the upload — that snapshot is
  // stale and would wipe everything typed meanwhile. Always read the latest
  // blocks through this mirror instead.
  const blocksRef = useRef(blocks);
  blocksRef.current = blocks;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const carouselInputRef = useRef<HTMLInputElement>(null);
  const [carouselTarget, setCarouselTarget] = useState<number | null>(null);
  const [pendingInsertIndex, setPendingInsertIndex] = useState<number | null>(null);
  const [pendingInsertType, setPendingInsertType] = useState<"video" | "image" | null>(null);
  const [replacingIndex, setReplacingIndex] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  // "blockIndex:itemIndex" for media whose file is missing from storage.
  const [missingMedia, setMissingMedia] = useState<Set<string>>(new Set());

  function markMissing(blockIndex: number, itemIndex: number) {
    setMissingMedia((prev) => {
      const key = `${blockIndex}:${itemIndex}`;
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }

  // Insert a block that reuses existing media (same url) — no re-upload. The
  // caption is carried over so the clip stays identifiable when reused again.
  function insertExistingMedia(item: MediaItem) {
    const caption = item.caption?.trim() || undefined;
    const block: Block =
      item.type === "video"
        ? { type: "video", url: item.url, tags: [], caption }
        : item.type === "image"
        ? { type: "image", url: item.url, tags: [], caption }
        : { type: "youtube", url: item.url, startTime: 0, endTime: 0, tags: [], caption };
    onChange([...blocks, block]);
    setPickerOpen(false);
  }

  function updateBlock(index: number, updated: Block) {
    const next = [...blocksRef.current];
    next[index] = updated;
    onChange(next);
  }

  function removeBlock(index: number) {
    onChange(blocks.filter((_, i) => i !== index));
  }

  function moveBlock(index: number, dir: -1 | 1) {
    const newIndex = index + dir;
    if (newIndex < 0 || newIndex >= blocks.length) return;
    const next = [...blocks];
    [next[index], next[newIndex]] = [next[newIndex], next[index]];
    onChange(next);
  }

  // Jump a block straight to the top, keeping the order of the rest.
  function moveBlockToTop(index: number) {
    if (index <= 0) return;
    const next = [...blocks];
    const [moved] = next.splice(index, 1);
    next.unshift(moved);
    onChange(next);
  }

  function addBlock(type: Block["type"], atIndex?: number) {
    const insertAt = atIndex ?? blocks.length;
    let newBlock: Block;
    switch (type) {
      case "text":
        newBlock = { type: "text", content: "" };
        break;
      case "image":
        setPendingInsertIndex(insertAt);
        setPendingInsertType("image");
        imageInputRef.current?.click();
        return;
      case "video":
        setPendingInsertIndex(insertAt);
        setPendingInsertType("video");
        fileInputRef.current?.click();
        return;
      case "youtube":
        newBlock = { type: "youtube", url: "", startTime: 0, endTime: 0, tags: [] };
        break;
      default:
        return;
    }
    const next = [...blocks];
    next.splice(insertAt, 0, newBlock);
    onChange(next);
  }

  // Shared upload helper: converts HEIC, enforces the size cap, and posts the
  // file. Returns the stored URL, or null if it was rejected/failed (an alert is
  // shown in that case).
  async function uploadFile(input: File): Promise<string | null> {
    let file = input;

    // HEIC → JPEG conversion
    if (file.name.toLowerCase().endsWith(".heic") || file.type === "image/heic") {
      try {
        const heic2any = (await import("heic2any")).default;
        const blob = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.9 });
        const converted = Array.isArray(blob) ? blob[0] : blob;
        file = new File([converted], file.name.replace(/\.heic$/i, ".jpg"), { type: "image/jpeg" });
      } catch {
        // If conversion fails, try uploading as-is
      }
    }

    // A rejected file has to say which file and why, by name and size. The old
    // message named neither, so a clip that could never upload looked like the
    // button simply doing nothing.
    const MB = (n: number) => `${Math.round((n / 1024 / 1024) * 10) / 10}MB`;
    const MAX_UPLOAD_BYTES = 500 * 1024 * 1024; // 500MB — trim longer footage into shorter clips
    if (file.size > MAX_UPLOAD_BYTES) {
      alert(
        tx(
          `「${file.name}」は ${MB(file.size)} あり、1ファイルの上限 500MB を超えています。\n` +
            `短く分割してからアップロードしてください。`,
          `“${file.name}” is ${MB(file.size)}, over the 500MB limit per file.\nPlease split it into shorter clips.`
        )
      );
      return null;
    }

    try {
      const { url: uploadUrl } = await fetch("/api/upload/ticket")
        .then((r) => (r.ok ? r.json() : { url: "/api/upload" }))
        .catch(() => ({ url: "/api/upload" }));
      const res = await fetch(uploadUrl, {
        method: "POST",
        headers: {
          "x-filename": encodeURIComponent(file.name),
          "Content-Type": file.type || "application/octet-stream",
        },
        body: file,
      });
      if (res.ok) {
        const { url, pendingConversion } = await res.json();
        // A video is stored as-is and made web-ready after the post is saved, so
        // the preview here may not play on a PC until that finishes.
        if (pendingConversion) setConversionNotice(true);
        return url as string;
      }
      const { error } = await res.json().catch(() => ({ error: null }));
      alert(
        tx(
          `「${file.name}」(${MB(file.size)}) をアップロードできませんでした。\n` + `${error || `サーバーエラー (${res.status})`}`,
          `“${file.name}” (${MB(file.size)}) couldn’t be uploaded.\n` + `${error || `Server error (${res.status})`}`
        )
      );
      return null;
    } catch (err) {
      alert(
        tx(
          `「${file.name}」(${MB(file.size)}) の送信中に接続が切れました。\n` +
            `通信環境を確認して、もう一度お試しください。\n(${String(err).slice(0, 120)})`,
          `The connection was lost while sending “${file.name}” (${MB(file.size)}).\n` +
            `Check your connection and try again.\n(${String(err).slice(0, 120)})`
        )
      );
      return null;
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (!files.length || pendingInsertIndex === null || !pendingInsertType) {
      e.target.value = "";
      return;
    }

    const type = pendingInsertType;
    const insertAt = pendingInsertIndex;

    // Upload the picked files one at a time (safer for the server than many big
    // uploads at once), collecting the stored urls in order.
    const uploaded: { type: "video" | "image"; url: string }[] = [];
    for (let i = 0; i < files.length; i++) {
      setUploading(insertAt);
      setUploadProgress(files.length > 1 ? tx(`アップロード中 ${i + 1} / ${files.length}`, `Uploading ${i + 1} of ${files.length}…`) : null);
      const url = await uploadFile(files[i]);
      if (url) uploaded.push({ type, url });
    }

    if (uploaded.length > 0) {
      // One file → a single media block (unchanged). Several → a swipeable
      // carousel that keeps them in one vertical slot.
      const newBlock: Block =
        uploaded.length === 1
          ? { type, url: uploaded[0].url, tags: [] }
          : { type: "carousel", items: uploaded, tags: [] };
      // Insert into the CURRENT blocks (not the pre-upload snapshot), and clamp
      // the position in case blocks were added/removed during the upload.
      const current = blocksRef.current;
      const next = [...current];
      next.splice(Math.min(insertAt, current.length), 0, newBlock);
      onChange(next);
    }

    setUploading(null);
    setUploadProgress(null);
    setPendingInsertIndex(null);
    setPendingInsertType(null);
    e.target.value = "";
  }

  // ----- carousel editing -----
  function removeCarouselItem(bi: number, ii: number) {
    const b = blocks[bi];
    if (b.type !== "carousel") return;
    const items = b.items.filter((_, k) => k !== ii);
    if (items.length === 0) removeBlock(bi);
    else if (items.length === 1) updateBlock(bi, { type: items[0].type, url: items[0].url, tags: b.tags ?? [], caption: b.caption });
    else updateBlock(bi, { ...b, items });
  }

  function moveCarouselItem(bi: number, ii: number, dir: -1 | 1) {
    const b = blocks[bi];
    if (b.type !== "carousel") return;
    const j = ii + dir;
    if (j < 0 || j >= b.items.length) return;
    const items = [...b.items];
    [items[ii], items[j]] = [items[j], items[ii]];
    updateBlock(bi, { ...b, items });
  }

  // Add more media to a block. Works for a carousel (append) and for a single
  // video/image block (converts it into a carousel with the original first).
  function handleAddMediaClick(index: number) {
    const b = blocksRef.current[index];
    if (b.type !== "carousel" && b.type !== "video" && b.type !== "image") return;
    setCarouselTarget(index);
    // Both kinds, whatever the set already holds. This used to be restricted to
    // the type of the set's FIRST item, which meant a photo set simply would not
    // show videos in the file picker — the file couldn't be chosen at all, with
    // nothing on screen to say why.
    if (carouselInputRef.current) {
      carouselInputRef.current.accept = "video/*,image/*,.heic,.HEIC";
    }
    carouselInputRef.current?.click();
  }

  /** What a picked file actually is, rather than what the set happens to hold. */
  function mediaTypeOf(file: File): "video" | "image" {
    if (file.type) return file.type.startsWith("video/") ? "video" : "image";
    return /\.(mp4|mov|qt|m4v|webm|avi|mkv)$/i.test(file.name) ? "video" : "image";
  }

  async function handleAddMedia(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    const index = carouselTarget;
    // Read the block as it is now, not as it was when this handler was created —
    // the file dialog can sit open for a while.
    const base = index === null ? null : blocksRef.current[index];
    if (
      !files.length ||
      index === null ||
      !base ||
      (base.type !== "carousel" && base.type !== "video" && base.type !== "image")
    ) {
      setCarouselTarget(null);
      e.target.value = "";
      return;
    }

    const tags = base.tags ?? [];
    const caption = base.caption;
    // Existing carousel items, or the single block as the first slide.
    let items =
      base.type === "carousel"
        ? [...base.items]
        : [{ type: base.type, url: base.url }];

    setUploading(index);
    for (let k = 0; k < files.length; k++) {
      setUploadProgress(files.length > 1 ? tx(`アップロード中 ${k + 1} / ${files.length}`, `Uploading ${k + 1} of ${files.length}…`) : null);
      const url = await uploadFile(files[k]);
      if (url) {
        // Typed from the file itself. Taking the type from the set's first item
        // silently filed a photo as a video, which then rendered as a broken
        // player rather than a picture.
        items = [...items, { type: mediaTypeOf(files[k]), url }];
        updateBlock(index, { type: "carousel", items, tags, caption });
      }
    }
    setUploading(null);
    setUploadProgress(null);
    setCarouselTarget(null);
    e.target.value = "";
  }

  // Swap the file behind an existing video/image block. The old file is deleted
  // from storage when the post is saved (see the post PATCH handler), so space
  // is reclaimed without breaking the post if the edit is cancelled.
  function handleReplaceClick(index: number) {
    const block = blocks[index];
    if (block.type !== "video" && block.type !== "image") return;
    setReplacingIndex(index);
    if (replaceInputRef.current) {
      replaceInputRef.current.accept =
        block.type === "video" ? "video/*" : "image/*,.heic,.HEIC";
    }
    replaceInputRef.current?.click();
  }

  async function handleReplaceFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const index = replacingIndex;
    if (!file || index === null) {
      setReplacingIndex(null);
      e.target.value = "";
      return;
    }

    setUploading(index);
    const url = await uploadFile(file);
    if (url) {
      // Re-read after the upload — the list may have changed while it ran.
      const block = blocksRef.current[index];
      if (block && (block.type === "video" || block.type === "image")) {
        updateBlock(index, { ...block, url });
      }
    }

    setUploading(null);
    setReplacingIndex(null);
    e.target.value = "";
  }

  return (
    <div className="space-y-3">
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        multiple
        className="hidden"
        onChange={handleFileUpload}
      />
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*,.heic,.HEIC"
        multiple
        className="hidden"
        onChange={handleFileUpload}
      />
      <input
        ref={replaceInputRef}
        type="file"
        className="hidden"
        onChange={handleReplaceFile}
      />
      <input
        ref={carouselInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={handleAddMedia}
      />

      {blocks.map((block, i) => (
        <div key={i}>
        {/* Group boundary: marking a block as a group start makes it open a new
            set in the post. The first block always opens one, so it only gets
            the title field. */}
        {i > 0 && (
          block.groupStart ? (
            <div className="fr-div is-on">
              <span className="fr-rule" />
              <input
                type="text"
                value={block.groupTitle ?? ""}
                onChange={(e) => updateBlock(i, { ...block, groupTitle: e.target.value })}
                placeholder={tx("グループ名（任意）", "Group name (optional)")}
                className="fr-in is-sm is-lift is-gt"
              />
              <button
                type="button"
                onClick={() => {
                  const next = { ...block };
                  delete next.groupStart;
                  delete next.groupTitle;
                  updateBlock(i, next);
                }}
                className="fr-edit fr-divb"
              >
                {tx("区切りを解除", "Remove divider")}
              </button>
              <span className="fr-rule" />
            </div>
          ) : (
            <div className="fr-div opacity-0 focus-within:opacity-100 hover:opacity-100 transition">
              <span className="fr-rule" />
              <button
                type="button"
                onClick={() => updateBlock(i, { ...block, groupStart: true })}
                className="fr-edit fr-divb"
              >
                {tx("ここで区切る", "Divide here")}
              </button>
              <span className="fr-rule" />
            </div>
          )
        )}
        {i === 0 && block.groupTitle !== undefined && (
          <div className="fr-div">
            <input
              type="text"
              value={block.groupTitle ?? ""}
              onChange={(e) => updateBlock(i, { ...block, groupTitle: e.target.value })}
              placeholder={tx("グループ名（任意）", "Group name (optional)")}
              className="fr-in is-sm is-lift is-gt"
            />
          </div>
        )}
        <div className="fr-blk">
          {/* The band: what the block is, and its controls */}
          <div className="fr-blk-h">
            <span className="fr-gn fr-lat">{BLOCK_NAME[block.type]}</span>
            <span className="fr-blk-c">
              <button type="button" onClick={() => moveBlockToTop(i)} disabled={i === 0} title={tx("一番上へ", "Move to top")} aria-label={tx("一番上へ", "Move to top")}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 4h14" />
                <path d="m7 13 5-5 5 5" />
                <path d="m7 19 5-5 5 5" />
              </svg>
              </button>
              <button type="button" onClick={() => moveBlock(i, -1)} disabled={i === 0} title={tx("上へ", "Move up")} aria-label={tx("上へ", "Move up")}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                <path d="m6 15 6-6 6 6" />
              </svg>
              </button>
              <button type="button" onClick={() => moveBlock(i, 1)} disabled={i === blocks.length - 1} title={tx("下へ", "Move down")} aria-label={tx("下へ", "Move down")}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                <path d="m6 9 6 6 6-6" />
              </svg>
              </button>
              <button type="button" onClick={() => removeBlock(i)} title={tx("削除", "Delete")} aria-label={tx("削除", "Delete")}>
                <CrossIcon size={11} />
              </button>
            </span>
          </div>
          <div className="fr-blk-b">

          {/* Block content */}
          {block.type === "text" && (
            <textarea
              value={block.content}
              onChange={(e) => updateBlock(i, { ...block, content: e.target.value })}
              placeholder={tx("文章を入力", "Enter text…")}
              rows={3}
              className="fr-in is-area"
            />
          )}

          {block.type === "image" && (
            <div>
              <div className="fr-mact">
                <div>
                  <button
                    type="button"
                    onClick={() => handleAddMediaClick(i)}
                    disabled={uploading === i}
                    title={tx("続けて見せる画像・動画を足す", "Add more to make a carousel")}
                    className="fr-btn is-sm"
                  >
                    {uploading === i ? tx("アップロード中…", "Uploading…") : tx("追加", "Add")}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReplaceClick(i)}
                    disabled={uploading === i}
                    className="fr-btn is-sm"
                  >
                    {uploading === i ? tx("差し替え中…", "Replacing…") : tx("差し替え", "Replace")}
                  </button>
                </div>
              </div>
              <img src={block.url} alt="" className="max-h-64 rounded-lg" />
              <CaptionInput
                value={block.caption ?? ""}
                onChange={(v) => updateBlock(i, { ...block, caption: v })}
              />
              <MediaTags
                tags={block.tags ?? []}
                onChange={(tags) => updateBlock(i, { ...block, tags })}
                suggestions={tagSuggestions}
              />
            </div>
          )}

          {block.type === "video" && (
            <div>
              <div className="fr-mact">
                <div>
                  <button
                    type="button"
                    onClick={() => handleAddMediaClick(i)}
                    disabled={uploading === i}
                    title={tx("続けて見せる画像・動画を足す", "Add more to make a carousel")}
                    className="fr-btn is-sm"
                  >
                    {uploading === i ? tx("アップロード中…", "Uploading…") : tx("追加", "Add")}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReplaceClick(i)}
                    disabled={uploading === i}
                    className="fr-btn is-sm"
                  >
                    {uploading === i ? tx("差し替え中…", "Replacing…") : tx("差し替え", "Replace")}
                  </button>
                </div>
              </div>
              <video src={block.url} controls playsInline className="max-h-64 rounded-lg" />
              <CaptionInput
                value={block.caption ?? ""}
                onChange={(v) => updateBlock(i, { ...block, caption: v })}
              />
              <MediaTags
                tags={block.tags ?? []}
                onChange={(tags) => updateBlock(i, { ...block, tags })}
                suggestions={tagSuggestions}
              />
            </div>
          )}

          {block.type === "youtube" && (
            <div className="space-y-2">
              <input
                type="url"
                value={block.url}
                onChange={(e) => updateBlock(i, { ...block, url: e.target.value })}
                placeholder="https://www.youtube.com/watch?v=..."
                className="fr-in"
              />
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 sm:gap-x-4">
                <TimeInput
                  label={tx("開始", "Start")}
                  value={block.startTime}
                  onChange={(v) => updateBlock(i, { ...block, startTime: v })}
                />
                <TimeInput
                  label={tx("終了", "End")}
                  value={block.endTime}
                  onChange={(v) => updateBlock(i, { ...block, endTime: v })}
                />
                {block.startTime > 0 || block.endTime > 0 ? (
                  <span className="fr-tlab is-range">
                    {formatTime(block.startTime)} – {block.endTime > 0 ? formatTime(block.endTime) : tx("最後", "end")}
                  </span>
                ) : null}
              </div>
              <CaptionInput
                value={block.caption ?? ""}
                onChange={(v) => updateBlock(i, { ...block, caption: v })}
              />
              <MediaTags
                tags={block.tags ?? []}
                onChange={(tags) => updateBlock(i, { ...block, tags })}
                suggestions={tagSuggestions}
              />
            </div>
          )}

          {block.type === "carousel" && (
            <div>
              <div className="fr-hint">
                {tx(`${block.items.length}件（投稿では横にスワイプ）`, `${block.items.length} items (swipe sideways in the post)`)}
              </div>
              <div className="flex gap-2 overflow-x-auto pt-2 pr-2 pb-1">
                {block.items.map((it, j) => (
                  <div key={j} className="relative shrink-0 w-40">
                    {it.type === "video" ? (
                      <video
                        src={`${it.url}#t=0.1`}
                        muted
                        playsInline
                        preload="metadata"
                        onError={() => markMissing(i, j)}
                        className="w-40 h-24 object-cover rounded-lg bg-black"
                      />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={it.url}
                        alt=""
                        onError={() => markMissing(i, j)}
                        className="w-40 h-24 object-cover rounded-lg"
                      />
                    )}
                    {/* A thumbnail whose file has gone shows as an empty black
                        box, which is indistinguishable from a dark first frame.
                        Say so, so the right one can be removed and re-uploaded. */}
                    {missingMedia.has(`${i}:${j}`) && (
                      <div className="absolute inset-0 rounded-lg bg-red-950/80 border border-red-500/60 flex items-center justify-center px-1 text-center">
                        <span className="text-[10px] leading-tight text-red-200">
                          {tx("ファイルなし", "File missing")}
                          <br />
                          {tx("削除して入れ直す", "Delete and add it again")}
                        </span>
                      </div>
                    )}
                    <span className="absolute top-1 left-1 text-[12px] font-semibold px-1.5 rounded bg-black/70 text-white">
                      {j + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeCarouselItem(i, j)}
                      aria-label="Remove from carousel"
                      className="absolute -top-1.5 -right-1.5 w-6 h-6 flex items-center justify-center fr-cx rounded-full"
                    >
                      <CrossIcon size={9} />
                    </button>
                    <div className="absolute bottom-1 inset-x-1 flex justify-between">
                      <button
                        type="button"
                        onClick={() => moveCarouselItem(i, j, -1)}
                        disabled={j === 0}
                        aria-label="Move left"
                        className="w-5 h-5 flex items-center justify-center bg-black/60 hover:bg-black/80 text-white rounded disabled:opacity-30"
                      >
                        ‹
                      </button>
                      <button
                        type="button"
                        onClick={() => moveCarouselItem(i, j, 1)}
                        disabled={j === block.items.length - 1}
                        aria-label="Move right"
                        className="w-5 h-5 flex items-center justify-center bg-black/60 hover:bg-black/80 text-white rounded disabled:opacity-30"
                      >
                        ›
                      </button>
                    </div>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => handleAddMediaClick(i)}
                  disabled={uploading === i}
                  className="fr-btn shrink-0 w-40 !h-24"
                >
                  {uploading === i ? tx("アップロード中…", "Uploading…") : tx("追加", "Add")}
                </button>
              </div>
              <CaptionInput
                value={block.caption ?? ""}
                onChange={(v) => updateBlock(i, { ...block, caption: v })}
              />
              <MediaTags
                tags={block.tags ?? []}
                onChange={(tags) => updateBlock(i, { ...block, tags })}
                suggestions={tagSuggestions}
              />
            </div>
          )}
          </div>
        </div>
        </div>
      ))}

      {uploading !== null && (
        <div className="fr-note !py-3">
          {uploadProgress ?? tx("アップロード中…", "Uploading…")}
        </div>
      )}

      {conversionNotice && (
        <div className="fr-info">
          {tx(
            ".MOV の動画は、保存したあとに自動でMP4へ変換されます（変換が終わるまでPCでは再生できないことがあります）。",
            ".MOV videos are converted to MP4 after you save (until that finishes they may not play on a PC)."
          )}
        </div>
      )}

      {/* Add block buttons */}
      <div className="fr-adds">
        <button
          type="button"
          onClick={() => addBlock("text")}
          className="fr-edit fr-add"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 3.5V2.5h8v1M7 2.5v9M5.5 11.5h3" /></svg>
          <span>{tx("文章", "Text")}</span>
        </button>
        <button
          type="button"
          onClick={() => addBlock("image")}
          className="fr-edit fr-add"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="1.5" y="2.5" width="11" height="9" rx="1.5" /><path d="M2 10l3-3 2.2 2.2L9 7.4l3.2 3.1" /></svg>
          <span>{tx("画像", "Image")}</span>
        </button>
        <button
          type="button"
          onClick={() => addBlock("video")}
          className="fr-edit fr-add"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="1.2" y="3.2" width="7.8" height="7.6" rx="1.5" /><path d="M9 6.4l3.8-2.2v5.6L9 7.6" /></svg>
          <span>{tx("動画", "Video")}</span>
        </button>
        <button
          type="button"
          onClick={() => addBlock("youtube")}
          className="fr-edit fr-add"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="1.2" y="2.7" width="11.6" height="8.6" rx="2.4" /><path d="M5.9 5.2l3 1.8-3 1.8z" fill="currentColor" /></svg>
          <span className="fr-lat">YouTube</span>
        </button>
        {mediaLibrary.length > 0 && (
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="fr-edit fr-add"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11.8 5.2A5 5 0 0 0 2.6 4.6M2.2 8.8a5 5 0 0 0 9.2.6M2.3 2.2v2.6h2.6M11.7 11.8V9.2H9.1" /></svg>
          <span>{tx("再利用", "Reuse")}</span>
          </button>
        )}
      </div>

      {pickerOpen && (
        <MediaPicker
          items={mediaLibrary}
          onPick={insertExistingMedia}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </div>
  );
}
