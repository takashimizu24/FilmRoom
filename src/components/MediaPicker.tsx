"use client";

import { extractYoutubeId } from "./VideoPlayer";
import { useTx } from "./LangContext";
import { CrossIcon } from "./PostFields";

export type MediaItem = {
  type: "video" | "image" | "youtube";
  url: string;
  postTitle: string;
  caption?: string;
};

// A modal that lists media already used on the team so it can be reused in the
// current post. Uploaded videos are playable here (preview) so similar clips can
// be told apart; the media's caption (hidden in the post) and its source post
// title are shown prominently as the label. Picking an item inserts a block that
// points at the SAME url, so uploaded files aren't duplicated in storage and
// YouTube links aren't retyped.
export default function MediaPicker({
  items,
  onPick,
  onClose,
}: {
  items: MediaItem[];
  onPick: (item: MediaItem) => void;
  onClose: () => void;
}) {
  const tx = useTx();
  return (
    <div
      className="fr-page-type fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="fr-pop w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pl-4 pr-2 py-2">
          <h3 className="fr-h2 !m-0">{tx("使った素材から選ぶ", "Reuse existing media")}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={tx("閉じる", "Close")}
            className="w-9 h-9 flex items-center justify-center"
          >
            <CrossIcon size={14} />
          </button>
        </div>

        {items.length === 0 ? (
          <div className="fr-none p-8">
            {tx("このチームの素材はまだありません", "No media has been added to this team yet.")}
          </div>
        ) : (
          <div className="overflow-y-auto px-4 pb-4 pt-1 grid grid-cols-1 sm:grid-cols-2 gap-4 content-start auto-rows-max">
            {items.map((item) => {
              const ytId = item.type === "youtube" ? extractYoutubeId(item.url) : null;
              const caption = item.caption?.trim();
              const typeLabel =
                item.type === "youtube" ? "YouTube" : item.type === "video" ? tx("動画", "Video") : tx("画像", "Image");
              return (
                <div
                  key={`${item.type}|${item.url}`}
                  className="fr-mcard flex flex-col overflow-hidden"
                >
                  <div className="relative aspect-video min-h-[160px] bg-black flex items-center justify-center">
                    {item.type === "image" && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.url} alt="" className="w-full h-full object-contain" />
                    )}
                    {item.type === "video" && (
                      <video
                        // "#t=0.1" hints mobile Safari to show the frame at 0.1s as a
                        // poster; the onLoadedMetadata seek forces that frame to
                        // actually paint on other browsers too, so clips aren't just
                        // black boxes you can't tell apart. `controls` = preview.
                        src={`${item.url}#t=0.1`}
                        controls
                        playsInline
                        preload="metadata"
                        onLoadedMetadata={(e) => {
                          const v = e.currentTarget;
                          if (v.currentTime === 0) {
                            try {
                              v.currentTime = 0.1;
                            } catch {
                              /* ignore seek errors */
                            }
                          }
                        }}
                        className="w-full h-full object-contain"
                      />
                    )}
                    {item.type === "youtube" &&
                      (ytId ? (
                        <iframe
                          src={`https://www.youtube.com/embed/${ytId}`}
                          title={caption || item.postTitle}
                          className="w-full h-full"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                        />
                      ) : (
                        <span className="text-white/70 text-sm">{tx("YouTubeのURLが正しくありません", "Invalid YouTube link")}</span>
                      ))}
                    <span className="absolute top-1 right-1 text-[12px] font-semibold px-1.5 py-0.5 rounded bg-black/70 text-white pointer-events-none">
                      {typeLabel}
                    </span>
                  </div>

                  <div className="flex flex-col gap-2 p-3">
                    <div className="min-w-0">
                      {caption ? (
                        <>
                          <p className="fr-stitle !whitespace-normal line-clamp-2">
                            {caption}
                          </p>
                          <p className="fr-hint line-clamp-1 !m-0">
                            {tx("投稿：", "From: ")}{item.postTitle}
                          </p>
                        </>
                      ) : (
                        <p className="fr-stitle !whitespace-normal line-clamp-2">
                          {item.postTitle || (
                            <span className="text-neutral-500 font-normal">{tx("無題", "Untitled")}</span>
                          )}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onPick(item)}
                      className="fr-btn is-main w-full"
                    >
                      {tx("これを使う", "Use this")}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
