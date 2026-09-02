import { describe, expect, it } from "vitest";
import {
  interpretZernioPlatform,
  matchZernioPlatform,
  unwrapZernioPost,
  zernioAccountId,
} from "../zernio-post-shape";

describe("unwrapZernioPost", () => {
  it("aceita { post }", () => {
    expect(unwrapZernioPost({ post: { _id: "1" } })?._id).toBe("1");
  });
});

describe("zernioAccountId", () => {
  it("lê objeto populado da GET", () => {
    expect(zernioAccountId({ _id: "acc1", username: "@x" })).toBe("acc1");
  });
});

describe("matchZernioPlatform", () => {
  const platforms = [
    { platform: "facebook", accountId: { _id: "fb" }, status: "published", platformPostUrl: "https://fb" },
    { platform: "instagram", accountId: { _id: "ig" }, status: "published", platformPostUrl: "https://ig" },
  ];

  it("casa por plataforma quando não há _id na Zernio", () => {
    expect(matchZernioPlatform(platforms, { platform: "instagram" })?.accountId._id).toBe("ig");
  });

  it("casa por accountId objeto", () => {
    expect(matchZernioPlatform(platforms, { accountId: "fb" })?.platform).toBe("facebook");
  });
});

describe("interpretZernioPlatform", () => {
  it("publica se o post já está published mesmo com plataforma pending", () => {
    expect(interpretZernioPlatform({ status: "pending" }, "published").status).toBe("published");
  });

  it("publica se existe URL", () => {
    expect(
      interpretZernioPlatform({ status: "publishing", platformPostUrl: "https://x" }, "publishing")
        .status,
    ).toBe("published");
  });
});
