import { describe, expect, it } from "vitest";
import { mapContactRow } from "@/features/inbox/contact-row";
import { initials, textIncludes } from "@/features/inbox/data";

describe("mapContactRow", () => {
  it("nome e telefone nulos viram string vazia", () => {
    const card = mapContactRow({
      id: "c1",
      name: null,
      phone: null,
      last_message: null,
    });
    expect(card.name).toBe("");
    expect(card.phone).toBe("");
    expect(card.lastMessage).toBe("");
  });
});

describe("initials", () => {
  it("não lança com nome nulo ou vazio", () => {
    expect(initials(null)).toBe("?");
    expect(initials(undefined)).toBe("?");
    expect(initials("")).toBe("?");
    expect(initials("   ")).toBe("?");
  });

  it("continua pegando as duas primeiras letras", () => {
    expect(initials("Bruno Russo")).toBe("BR");
  });
});

describe("textIncludes", () => {
  it("não lança com haystack nulo", () => {
    expect(textIncludes(null, "jaq")).toBe(false);
    expect(textIncludes(undefined, "jaq")).toBe(false);
    expect(textIncludes("Jaqueline", "jaq")).toBe(true);
  });

  it("filtro de conversas não explode com contato sem nome", () => {
    const contacts = [
      mapContactRow({ id: "1", name: null, phone: null, last_message: null }),
      mapContactRow({ id: "2", name: "Jaqueline", phone: "11999999999", last_message: "oi" }),
    ];
    const query = "jaq";
    expect(() => {
      contacts.filter(
        (c) =>
          textIncludes(c.name, query) ||
          textIncludes(c.phone, query) ||
          textIncludes(c.lastMessage, query),
      );
    }).not.toThrow();
    expect(
      contacts.filter(
        (c) =>
          textIncludes(c.name, query) ||
          textIncludes(c.phone, query) ||
          textIncludes(c.lastMessage, query),
      ),
    ).toHaveLength(1);
  });
});
