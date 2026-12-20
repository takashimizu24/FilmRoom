"use client";

import { useTx } from "@/components/LangContext";
import { useState, useRef } from "react";
import type { Block } from "@/lib/types";
import TagAutocomplete from "./TagAutocomplete";
import MediaPicker, { type MediaItem } from "./MediaPicker";

type TagSuggestion = { name: string; color?: string | null };

function TimeInput({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const hours = Math.floor(value / 3600);
  const min = Math.floor((value % 3600) / 60);
  const sec = value % 60;
  const set = (h: number, m: number, s: number) => onChange(Math.max(0, h * 3600 + m * 60 + s));
  const fieldClass =
    "w-16 px-2 py-1 border border-neutral-700 rounded text-sm text-neutral-100 bg-neutral-800";
  return (
    <div className="flex items-center gap-1">
      <span className="text-xs text-neutral-500 w-10 shrink-0">{label}</span>
      <input
        type="number"
        min={0}
        value={hours}
        onChange={(e) => set(Number(e.target.value) || 0, min, sec)}
        className={fieldClass}
        placeholder="hr"
        aria-label={`${label} hours`}
      />
      <span className="text-xs text-neutral-600">:</span>
      <input
        type="number"
        min={0}
        max={59}
        value={min}
        onChange={(e) => set(hours, Number(e.target.value) || 0, sec)}
        className={fieldClass}
        placeholder="min"
        aria-label={`${label} minutes`}
      />
      <span className="text-xs text-neutral-600">:</span>
      <input
        type="number"
        min={0}
        max={59}
        value={sec}
        onChange={(e) => set(hours, min, Number(e.target.value) || 0)}
        className={fieldClass}
        placeholder="sec"
        aria-label={`${label} seconds`}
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
  return (
    <div className="mt-2">
      <TagAutocomplete
        onAdd={(name) => {
          if (!tags.includes(name)) onChange([...tags, name]);
        }}
        suggestions={suggestions}
        existing={tags}
        placeholder="Add a tag..."
        size="sm"
        buttonLabel="Add Tag"
      />
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {tags.map((tag) => (
            <span
              key={tag}
              className="flex items-center gap-1 px-2 py-0.5 bg-neutral-800 rounded-full text-xs text-neutral-300"
            >
              #{tag}
              <button
                type="button"
                onClick={() => onChange(tags.filter((t) => t !== tag))}
                className="text-neutral-500 hover:text-neutral-300"
              >
                ×
              </button>
            </span>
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
  return (
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="Caption (only shown when reusing)"
      className="w-full mt-2 px-3 py-1.5 border border-neutral-700 rounded-lg text-xs text-neutral-100 bg-neutral-800 placeholder-neutral-500 focus:ring-2 focus:ring-neutral-500 focus:border-transparent"
    />
  );
}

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
      setUploadProgress(files.length > 1 ? `Uploading ${i + 1} of ${files.length}…` : null);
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
      setUploadProgress(files.length > 1 ? `Uploading ${k + 1} of ${files.length}…` : null);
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
            <div className="flex items-center gap-2 mt-6 mb-2">
              <span className="h-px flex-1 bg-sky-400/30" />
              <input
                type="text"
                value={block.groupTitle ?? ""}
                onChange={(e) => updateBlock(i, { ...block, groupTitle: e.target.value })}
                placeholder={tx("グループ名（任意）", "Group name (optional)")}
                className="w-40 sm:w-56 px-2 py-1 bg-neutral-800 border border-neutral-700 rounded-lg text-xs text-neutral-100 placeholder-neutral-600 focus:ring-2 focus:ring-neutral-500 focus:border-transparent"
              />
              <button
                type="button"
                onClick={() => {
                  const next = { ...block };
                  delete next.groupStart;
                  delete next.groupTitle;
                  updateBlock(i, next);
                }}
                className="text-[11px] text-neutral-500 hover:text-neutral-300 transition shrink-0"
              >
                {tx("区切りを解除", "Remove divider")}
              </button>
              <span className="h-px flex-1 bg-sky-400/30" />
            </div>
          ) : (
            <div className="flex items-center gap-2 my-2 opacity-0 focus-within:opacity-100 hover:opacity-100 transition">
              <span className="h-px flex-1 bg-lift-2" />
              <button
                type="button"
                onClick={() => updateBlock(i, { ...block, groupStart: true })}
                className="text-[11px] text-neutral-500 hover:text-neutral-200 border border-line hover:border-line-strong rounded-full px-2.5 py-0.5 transition shrink-0"
              >
                {tx("ここで区切る", "Divide here")}
              </button>
              <span className="h-px flex-1 bg-lift-2" />
            </div>
          )
        )}
        {i === 0 && block.groupTitle !== undefined && (
          <div className="flex items-center gap-2 mb-2">
            <input
              type="text"
              value={block.groupTitle ?? ""}
              onChange={(e) => updateBlock(i, { ...block, groupTitle: e.target.value })}
              placeholder={tx("グループ名（任意）", "Group name (optional)")}
              className="w-40 sm:w-56 px-2 py-1 bg-neutral-800 border border-neutral-700 rounded-lg text-xs text-neutral-100 placeholder-neutral-600 focus:ring-2 focus:ring-neutral-500 focus:border-transparent"
            />
          </div>
        )}
        <div className="group relative bg-neutral-900 border border-neutral-800 rounded-xl p-4">
          {/* Block controls */}
          <div className="absolute -left-10 top-1/2 -translate-y-1/2 flex flex-col gap-1">
            <button
              type="button"
              onClick={() => moveBlockToTop(i)}
              disabled={i === 0}
              className="w-7 h-7 bg-neutral-800 hover:bg-neutral-700 rounded flex items-center justify-center text-neutral-400 hover:text-neutral-200 transition disabled:opacity-30 disabled:hover:bg-neutral-800"
              title="Move to top"
              aria-label="Move to top"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 4h14" />
                <path d="m7 13 5-5 5 5" />
                <path d="m7 19 5-5 5 5" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => moveBlock(i, -1)}
              disabled={i === 0}
              className="w-7 h-7 bg-neutral-800 hover:bg-neutral-700 rounded flex items-center justify-center text-neutral-400 hover:text-neutral-200 transition disabled:opacity-30 disabled:hover:bg-neutral-800"
              title="Move up"
              aria-label="Move up"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                <path d="m6 15 6-6 6 6" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => moveBlock(i, 1)}
              disabled={i === blocks.length - 1}
              className="w-7 h-7 bg-neutral-800 hover:bg-neutral-700 rounded flex items-center justify-center text-neutral-400 hover:text-neutral-200 transition disabled:opacity-30 disabled:hover:bg-neutral-800"
              title="Move down"
              aria-label="Move down"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
          </div>
          <button
            type="button"
            onClick={() => removeBlock(i)}
            className="absolute -right-2 -top-2 w-7 h-7 sm:w-6 sm:h-6 flex items-center justify-center bg-neutral-600 text-neutral-100 rounded-full text-sm shadow-md transition hover:bg-neutral-500"
            title="Delete"
          >×</button>

          {/* Block content */}
          {block.type === "text" && (
            <textarea
              value={block.content}
              onChange={(e) => updateBlock(i, { ...block, content: e.target.value })}
              placeholder="Enter text..."
              rows={3}
              className="w-full px-3 py-2 border border-neutral-700 rounded-lg text-sm text-neutral-100 bg-neutral-800 placeholder-neutral-500 focus:ring-2 focus:ring-neutral-500 focus:border-transparent resize-y"
            />
          )}

          {block.type === "image" && (
            <div>
              <div className="text-xs text-neutral-500 mb-1 flex items-center justify-between">
                <span>Image</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => handleAddMediaClick(i)}
                    disabled={uploading === i}
                    title="Add more to make a carousel"
                    className="text-neutral-400 hover:text-neutral-200 transition disabled:opacity-50"
                  >
                    {uploading === i ? "Uploading…" : "+ Add"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReplaceClick(i)}
                    disabled={uploading === i}
                    className="text-neutral-400 hover:text-neutral-200 transition disabled:opacity-50"
                  >
                    {uploading === i ? "Replacing…" : "Replace"}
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
              <div className="text-xs text-neutral-500 mb-1 flex items-center justify-between">
                <span>Video</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => handleAddMediaClick(i)}
                    disabled={uploading === i}
                    title="Add more to make a carousel"
                    className="text-neutral-400 hover:text-neutral-200 transition disabled:opacity-50"
                  >
                    {uploading === i ? "Uploading…" : "+ Add"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReplaceClick(i)}
                    disabled={uploading === i}
                    className="text-neutral-400 hover:text-neutral-200 transition disabled:opacity-50"
                  >
                    {uploading === i ? "Replacing…" : "Replace"}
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
              <div className="text-xs text-neutral-500">YouTube</div>
              <input
                type="url"
                value={block.url}
                onChange={(e) => updateBlock(i, { ...block, url: e.target.value })}
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full px-3 py-2 border border-neutral-700 rounded-lg text-sm text-neutral-100 bg-neutral-800 placeholder-neutral-500 focus:ring-2 focus:ring-neutral-500 focus:border-transparent"
              />
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 sm:gap-x-4">
                <TimeInput
                  label="Start"
                  value={block.startTime}
                  onChange={(v) => updateBlock(i, { ...block, startTime: v })}
                />
                <TimeInput
                  label="End"
                  value={block.endTime}
                  onChange={(v) => updateBlock(i, { ...block, endTime: v })}
                />
                {block.startTime > 0 || block.endTime > 0 ? (
                  <span className="text-xs text-neutral-400 self-center">
                    {formatTime(block.startTime)} – {block.endTime > 0 ? formatTime(block.endTime) : "end"}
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
              <div className="text-xs text-neutral-500 mb-1.5">
                Carousel — {block.items.length} items (swipe horizontally in the post)
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1">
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
                    <span className="absolute top-1 left-1 text-[10px] px-1 rounded bg-black/70 text-neutral-200">
                      {j + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeCarouselItem(i, j)}
                      aria-label="Remove from carousel"
                      className="absolute -top-1.5 -right-1.5 w-5 h-5 flex items-center justify-center bg-neutral-600 hover:bg-neutral-500 text-neutral-100 rounded-full text-xs shadow"
                    >
                      ×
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
                  className="shrink-0 w-40 h-24 border-2 border-dashed border-neutral-700 hover:border-neutral-500 rounded-lg text-neutral-400 hover:text-neutral-200 flex items-center justify-center text-sm transition disabled:opacity-50"
                >
                  {uploading === i ? "Uploading…" : "+ Add"}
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
      ))}

      {uploading !== null && (
        <div className="text-center py-3 text-sm text-neutral-500">
          {uploadProgress ?? "Uploading..."}
        </div>
      )}

      {conversionNotice && (
        <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
          {tx(
            ".MOV の動画は、保存したあとに自動でMP4へ変換されます（変換が終わるまでPCでは再生できないことがあります）。",
            ".MOV videos are converted to MP4 after you save (until that finishes they may not play on a PC)."
          )}
        </div>
      )}

      {/* Add block buttons */}
      <div className="flex flex-wrap gap-2 pt-2">
        <button
          type="button"
          onClick={() => addBlock("text")}
          className="flex items-center gap-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm text-neutral-300 transition"
        >
          <span className="text-base">T</span> Text
        </button>
        <button
          type="button"
          onClick={() => addBlock("image")}
          className="flex items-center gap-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm text-neutral-300 transition"
        >
          <span className="text-base">🖼</span> Image
        </button>
        <button
          type="button"
          onClick={() => addBlock("video")}
          className="flex items-center gap-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm text-neutral-300 transition"
        >
          <span className="text-base">🎬</span> Video
        </button>
        <button
          type="button"
          onClick={() => addBlock("youtube")}
          className="flex items-center gap-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm text-neutral-300 transition"
        >
          <span className="text-base">▶</span> YouTube
        </button>
        {mediaLibrary.length > 0 && (
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm text-neutral-300 transition"
          >
            <span className="text-base">♻</span> Reuse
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
