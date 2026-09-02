import { describe, expect, it } from "vitest";
import {
  interpretZernioPlatform,
  instagramPostIdFromZernioPlatforms,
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

  it("não usa a linha Facebook quando o pedido é Instagram", () => {
    const mixed = [
      {
        _id: "row-fb",
        platform: "facebook",
        accountId: { _id: "shared" },
        platformPostId: "1300954063102256_122098583973466777",
      },
      {
        _id: "row-ig",
        platform: "instagram",
        accountId: { _id: "ig" },
        platformPostId: "17841400000000000",
      },
    ];
    expect(
      matchZernioPlatform(mixed, { platform: "instagram", accountId: "shared" })?.platform,
    ).toBe("instagram");
    expect(matchZernioPlatform(mixed, { platform: "instagram", accountId: "ig" })?._id).toBe("row-ig");
    expect(
      matchZernioPlatform(mixed, { platform: "instagram", zernioTargetId: "row-fb" })?._id,
    ).toBe("row-ig");
  });

  it("não cruza Facebook quando há mais de um Instagram", () => {
    const mixed = [
      {
        _id: "row-fb",
        platform: "facebook",
        accountId: { _id: "shared" },
      },
      { _id: "row-ig-a", platform: "instagram", accountId: { _id: "ig-a" } },
      { _id: "row-ig-b", platform: "instagram", accountId: { _id: "ig-b" } },
    ];
    expect(
      matchZernioPlatform(mixed, { platform: "instagram", accountId: "shared" }),
    ).toBeNull();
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

describe("instagramPostIdFromZernioPlatforms", () => {
  it("não devolve id página_post do Facebook", () => {
    const platforms = [
      {
        platform: "facebook",
        platformPostId: "1300954063102256_122098583973466777",
      },
      {
        platform: "instagram",
        platformPostId: "1300954063102256_122098583973466777",
        platformPostUrl: "https://www.instagram.com/p/AbC123xyz/",
      },
    ];
    expect(instagramPostIdFromZernioPlatforms(platforms, {})).toBe("AbC123xyz");
  });

  it("usa o id numérico do Instagram quando não é página_post", () => {
    expect(
      instagramPostIdFromZernioPlatforms(
        [{ platform: "instagram", platformPostId: "17841400000000000" }],
        {},
      ),
    ).toBe("17841400000000000");
  });
});
