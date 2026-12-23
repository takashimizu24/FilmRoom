"use client";

import { useState } from "react";
import { useComments, type Message } from "./CommentsContext";
import { useTx } from "./LangContext";
import { linkify } from "@/lib/linkify";
import { useIme } from "@/lib/ime";

/** 2026.12.23 14:05, as dates read everywhere else */
const stamp = (iso: string) => {
  const d = new Date(iso), p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

// A threaded comment list + composer scoped to one target: a specific block
// (`blockRef` = index) or the whole post (`blockRef` = null). Replies are kept
// two levels deep, YouTube-style, with a View/Hide toggle.
export default function CommentSection({
  blockRef,
  placeholder,
  emptyText,
  autoFocusComposer = false,
}: {
  blockRef: number | null;
  placeholder?: string;
  emptyText?: string;
  autoFocusComposer?: boolean;
}) {
  const tx = useTx();
  const {
    session,
    postAuthorId,
    postMessage,
    deleteMessage,
    refetch,
    translations,
    translating,
    translateError,
    handleTranslate,
    topLevelFor,
    repliesFor,
  } = useComments();

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyInput, setReplyInput] = useState("");
  const [openThreads, setOpenThreads] = useState<Record<string, boolean>>({});
  const { imeProps, composing } = useIme();

  const topLevel = topLevelFor(blockRef);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim() || sending) return;
    setSending(true);
    const ok = await postMessage(input, { blockRef });
    if (ok) {
      setInput("");
      await refetch();
    }
    setSending(false);
  }

  async function handleReply(threadId: string) {
    if (!replyInput.trim() || sending) return;
    setSending(true);
    const ok = await postMessage(replyInput, { parentId: threadId });
    if (ok) {
      setReplyInput("");
      setReplyingTo(null);
      setOpenThreads((p) => ({ ...p, [threadId]: true }));
      await refetch();
    }
    setSending(false);
  }

  function startReply(threadId: string, mentionName?: string) {
    setReplyingTo(threadId);
    setReplyInput(mentionName ? `@${mentionName} ` : "");
  }

  async function handleDelete(msg: Message) {
    const replyCount = msg.parentId ? 0 : repliesFor(msg.id).length;
    const message =
      replyCount > 0
        ? tx(`このコメントと返信${replyCount}件を削除しますか？`, `Delete this comment and its ${replyCount} ${replyCount === 1 ? "reply" : "replies"}?`)
        : tx("このコメントを削除しますか？", "Delete this comment?");
    if (!window.confirm(message)) return;
    await deleteMessage(msg.id);
  }

  function Comment({
    msg,
    threadId,
    isReply,
  }: {
    msg: Message;
    threadId: string;
    isReply?: boolean;
  }) {
    return (
      <div className="flex gap-3">
        <div
          className={`fr-av${isReply ? " is-sm" : ""}`}
        >
          {msg.user.name[0]}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="fr-cn">{msg.user.name}</span>
            <span className="fr-ct">
              {stamp(msg.createdAt)}
            </span>
          </div>
          <p className="fr-cm">
            {linkify(msg.content)}
          </p>
          {translations[msg.id] && (
            <p className="fr-cm is-tr">
              {linkify(translations[msg.id])}
            </p>
          )}
          {translateError === msg.id && (
            <p className="fr-bad">{tx("翻訳できませんでした。もう一度お試しください。", "Translation failed. Try again.")}</p>
          )}
          <div className="flex items-center gap-3 mt-1">
            <button
              type="button"
              onClick={() => handleTranslate(msg)}
              disabled={translating === msg.id}
              className="fr-link"
            >
              {translating === msg.id
                ? tx("翻訳中…", "Translating…")
                : translations[msg.id]
                  ? tx("翻訳を閉じる", "Hide translation")
                  : tx("翻訳", "Translate")}
            </button>
            {session && (
              <button
                type="button"
                onClick={() => startReply(threadId, isReply ? msg.user.name : undefined)}
                className="fr-link"
              >
                {tx("返信", "Reply")}
              </button>
            )}
            {session?.user?.id &&
              (session.user.id === msg.userId || session.user.id === postAuthorId) && (
                <button
                  type="button"
                  onClick={() => handleDelete(msg)}
                  className="fr-link"
                >
                  {tx("削除", "Delete")}
                </button>
              )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {topLevel.length === 0 ? (
        <p className="fr-none">{emptyText ?? tx("コメントはまだありません", "No comments yet.")}</p>
      ) : (
        topLevel.map((top) => {
          const replies = repliesFor(top.id);
          const open = openThreads[top.id];
          return (
            <div key={top.id} className="space-y-3">
              <Comment msg={top} threadId={top.id} />

              {replies.length > 0 && (
                <div className="pl-9">
                  <button
                    type="button"
                    onClick={() => setOpenThreads((p) => ({ ...p, [top.id]: !p[top.id] }))}
                    className="fr-link mb-2"
                  >
                    {open
                      ? tx("返信を閉じる", "Hide replies")
                      : tx(`返信${replies.length}件を見る`, `View ${replies.length} ${replies.length === 1 ? "reply" : "replies"}`)}
                  </button>
                  {open && (
                    <div className="space-y-3">
                      {replies.map((r) => (
                        <Comment key={r.id} msg={r} threadId={top.id} isReply />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {replyingTo === top.id && session && (
                <div className="pl-9 flex gap-2">
                  <input
                    type="text"
                    autoFocus
                    value={replyInput}
                    onChange={(e) => setReplyInput(e.target.value)}
                    {...imeProps}
                    onKeyDown={(e) => {
                      // Enter confirms a kana→kanji conversion before it means
                      // "send"; sending here would post the half-typed reply.
                      if (composing(e)) return;
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleReply(top.id);
                      }
                    }}
                    placeholder={tx("返信を書く", "Write a reply…")}
                    className="fr-in is-sm flex-1 min-w-0"
                  />
                  <button
                    type="button"
                    onClick={() => handleReply(top.id)}
                    disabled={sending || !replyInput.trim()}
                    className="fr-btn is-main is-sm"
                  >
                    {tx("返信", "Reply")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReplyingTo(null);
                      setReplyInput("");
                    }}
                    className="fr-link shrink-0"
                  >
                    {tx("キャンセル", "Cancel")}
                  </button>
                </div>
              )}
            </div>
          );
        })
      )}

      {session && (
        <form onSubmit={handleSend} className="flex gap-2">
          <input
            type="text"
            value={input}
            autoFocus={autoFocusComposer}
            onChange={(e) => setInput(e.target.value)}
            {...imeProps}
            // Enter submits this form implicitly, so the Enter that only
            // confirms a conversion has to be swallowed.
            onKeyDown={(e) => {
              if (e.key === "Enter" && composing(e)) e.preventDefault();
            }}
            placeholder={placeholder ?? tx("コメントを書く", "Write a comment…")}
            className="fr-in is-sm flex-1 min-w-0"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="fr-btn is-main is-sm"
          >
            {tx("送信", "Send")}
          </button>
        </form>
      )}
    </div>
  );
}
