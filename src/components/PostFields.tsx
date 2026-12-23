"use client";

import BlockEditor from "@/components/BlockEditor";
import TagAutocomplete from "@/components/TagAutocomplete";
import SchedulePicker, { type useSchedule } from "@/components/SchedulePicker";
import { useTx } from "@/components/LangContext";
import type { MediaItem } from "@/components/MediaPicker";
import type { Block } from "@/lib/types";

type Option = { id: string; name: string };

export function Chevron() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 5l4 4 4-4" />
    </svg>
  );
}

export function CrossIcon({ size = 10 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" aria-hidden="true" className="block">
      <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" />
    </svg>
  );
}

/** A chosen tag, with the button that takes it off. */
export function TagChip({ name, onRemove }: { name: string; onRemove: () => void }) {
  const tx = useTx();
  return (
    <span className="fr-pick">
      <span className="fr-pick-t">#{name}</span>
      <button type="button" onClick={onRemove} aria-label={tx(`${name} を外す`, `Remove ${name}`)}>
        <CrossIcon />
      </button>
    </span>
  );
}

function Select({ label, value, onChange, options, none }: { label: string; value: string; onChange: (v: string) => void; options: Option[]; none?: string }) {
  return (
    <label className="fr-f">
      <span className="fr-lab">{label}</span>
      <span className="fr-sel">
        <select value={value} onChange={(e) => onChange(e.target.value)} className="fr-in">
          {none !== undefined && <option value="">{none}</option>}
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
        <Chevron />
      </span>
    </label>
  );
}

/** The fields of a post, the same on the new post and the edit screen. The team is chosen only when making one. */
export default function PostFields({
  team,
  title,
  setTitle,
  groups,
  groupId,
  setGroupId,
  sched,
  tags,
  setTags,
  tagSuggestions,
  blocks,
  setBlocks,
  mediaLibrary,
}: {
  team?: { options: Option[]; value: string; onChange: (id: string) => void };
  title: string;
  setTitle: (v: string) => void;
  groups: Option[];
  groupId: string;
  setGroupId: (v: string) => void;
  sched: ReturnType<typeof useSchedule>;
  tags: string[];
  setTags: (v: string[]) => void;
  tagSuggestions: { name: string; color: string | null }[];
  blocks: Block[];
  setBlocks: (v: Block[]) => void;
  mediaLibrary: MediaItem[];
}) {
  const tx = useTx();
  return (
    <>
      <div className="fr-box">
        {team && team.options.length > 1 && (
          <Select label={tx("チーム", "Team")} value={team.value} onChange={team.onChange} options={team.options} />
        )}
        <label className="fr-f">
          <span className="fr-lab">{tx("タイトル", "Title")}</span>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            placeholder={tx("例：12/22 練習 振り返り", "e.g. vs Team A - Q3 Analysis")}
            className="fr-in"
          />
        </label>
        {groups.length > 0 && (
          <Select label={tx("グループ", "Group")} value={groupId} onChange={setGroupId} options={groups} none={tx("グループなし", "No group")} />
        )}
        <SchedulePicker s={sched} />
        <div className="fr-f">
          <span className="fr-lab">{tx("タグ", "Tags")}</span>
          <TagAutocomplete
            onAdd={(name) => {
              if (!tags.includes(name)) setTags([...tags, name]);
            }}
            suggestions={tagSuggestions}
            existing={tags}
            placeholder={tx("例：オフェンス", "e.g. offense, Q3")}
          />
          {tags.length > 0 && (
            <div className="fr-picks">
              {tags.map((tag) => (
                <TagChip key={tag} name={tag} onRemove={() => setTags(tags.filter((t) => t !== tag))} />
              ))}
            </div>
          )}
        </div>
      </div>

      <h2 className="fr-h2">{tx("内容", "Content")}</h2>
      <BlockEditor blocks={blocks} onChange={setBlocks} tagSuggestions={tagSuggestions} mediaLibrary={mediaLibrary} />
    </>
  );
}
