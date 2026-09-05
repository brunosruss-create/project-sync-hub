import { describe, expect, it } from "vitest";
import {
  flattenZernioComments,
  formatCommentAge,
  parseCommentReceivedPayload,
  parseRemoteComment,
  shouldMarkBackfillUnread,
  snippet,
} from "@/lib/social-comment-inbox";
import { mapSocialCommentRow, commentAuthorLabel } from "@/features/social-compose/social-comment-row";
import { socialJobHint } from "@/features/social-compose/social-channel-capabilities";

describe("parseCommentReceivedPayload", () => {
  it("lê o formato aninhado da Zernio", () => {
    const parsed = parseCommentReceivedPayload({
      event: "comment.received",
      comment: {
        id: "c1",
        platform: "instagram",
        text: "🔥",
        from: { username: "chriskellermann", name: "Chris" },
        created_at: "2026-09-05T12:00:00.000Z",
        postId: "ig_media_1",
      },
      post: { id: "zernio_post", platformPostId: "ig_media_1" },
      account: { accountId: "acc_1" },
    });
    expect(parsed).toMatchObject({
      platformCommentId: "c1",
      platform: "instagram",
      message: "🔥",
      authorUsername: "chriskellermann",
      authorName: "Chris",
      platformPostId: "ig_media_1",
      accountId: "acc_1",
    });
  });

  it("ignora payload sem id", () => {
    expect(parseCommentReceivedPayload({ comment: { text: "oi" } })).toBeNull();
  });
});

describe("parseRemoteComment + flatten", () => {
  it("achata respostas no mesmo inbox", () => {
    const flat = flattenZernioComments([
      { id: "a", message: "pai", replies: [{ id: "b", text: "filho" }] },
    ]);
    expect(flat.map((c) => c.id)).toEqual(["a", "b"]);
    expect(parseRemoteComment(flat[1])?.message).toBe("filho");
  });
});

describe("backfill unread + idade", () => {
  const now = Date.parse("2026-09-05T18:00:00.000Z");

  it("marca não lido só nas últimas 24h", () => {
    expect(shouldMarkBackfillUnread("2026-09-05T10:00:00.000Z", now)).toBe(true);
    expect(shouldMarkBackfillUnread("2026-09-03T18:00:00.000Z", now)).toBe(false);
    expect(shouldMarkBackfillUnread(null, now)).toBe(false);
  });

  it("formata idade em português", () => {
    expect(formatCommentAge("2026-09-05T17:59:00.000Z", now)).toBe("há 1 min");
    expect(formatCommentAge("2026-09-05T16:00:00.000Z", now)).toBe("há 2 h");
    expect(formatCommentAge("2026-09-03T18:00:00.000Z", now)).toBe("há 2 d");
  });
});

describe("mapper", () => {
  it("mapeia a linha do banco", () => {
    const row = mapSocialCommentRow({
      id: "u1",
      owner_user_id: "own",
      post_id: "p1",
      social_post_target_id: null,
      platform: "instagram",
      platform_comment_id: "c1",
      platform_post_id: "ig1",
      author_name: null,
      author_username: "ana",
      message: "oi",
      remote_created_at: "2026-09-05T12:00:00.000Z",
      is_hidden: false,
      is_read: false,
      created_at: "x",
      updated_at: "y",
    });
    expect(row.authorUsername).toBe("ana");
    expect(commentAuthorLabel(row)).toBe("ana");
    expect(snippet("Chega de responder tudo manualmente agora", 20)).toMatch(/…$/);
  });
});

describe("socialJobHint comments", () => {
  it("não fala em fio", () => {
    expect(socialJobHint("comments", "instagram")).not.toMatch(/fio/i);
    expect(socialJobHint("comments", "instagram")).toMatch(/Direct/);
  });
});
