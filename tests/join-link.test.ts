import { describe, it, expect } from "vitest";
import jsQR from "jsqr";
import { joinLink, joinLinkLabel, qrModules, qrPath, readJoinCode, QR_QUIET_ZONE } from "../src/lib/join-link";

describe("joinLink", () => {
  it("puts the code after #, where it is never sent to a server", () => {
    expect(joinLink("https://cybersecurity.readyforcelabs.com", "ab3x9k")).toBe(
      "https://cybersecurity.readyforcelabs.com/#join=AB3X9K",
    );
    expect(joinLink("http://localhost:3001/", "ZZZZ99")).toBe("http://localhost:3001/#join=ZZZZ99");
    expect(new URL(joinLink("https://example.test", "AB3X9K")).search).toBe("");
  });

  it("has a short form for the projector", () => {
    expect(joinLinkLabel("https://cybersecurity.readyforcelabs.com")).toBe("cybersecurity.readyforcelabs.com");
  });
});

describe("readJoinCode", () => {
  it("reads the code back from a join link", () => {
    const url = new URL(joinLink("https://example.test", "AB3X9K"));
    expect(readJoinCode(url)).toBe("AB3X9K");
  });

  it("accepts lower case and the ?join= form", () => {
    expect(readJoinCode({ hash: "#join=ab3x9k" })).toBe("AB3X9K");
    expect(readJoinCode({ search: "?join=AB3X9K", hash: "" })).toBe("AB3X9K");
    expect(readJoinCode({ hash: "#x=1&join=AB3X9K" })).toBe("AB3X9K");
  });

  it("ignores anything that could not be a session code", () => {
    for (const hash of ["", "#", "#join=", "#join=ABC", "#join=ABCDEFG", "#join=ABCDE0", "#join=<script>", "#join=__proto__", "#other=AB3X9K", "#AB3X9K"]) {
      expect(readJoinCode({ hash, search: "" })).toBeNull();
    }
    expect(readJoinCode({})).toBeNull();
  });
});

/** Paint the squares as pixels, the way a camera would see them. */
function toImage(modules: boolean[][], scale: number) {
  const size = modules.length * scale;
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dark = modules[Math.floor(y / scale)][Math.floor(x / scale)];
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = dark ? 0 : 255;
      data[i + 3] = 255;
    }
  }
  return { data, size };
}

describe("the join QR code", () => {
  const link = joinLink("https://cybersecurity.readyforcelabs.com", "AB3X9K");
  const modules = qrModules(link);

  it("is square with a clear border all round", () => {
    expect(modules.length).toBeGreaterThan(21);
    for (const row of modules) expect(row).toHaveLength(modules.length);
    const n = modules.length;
    for (let i = 0; i < n; i++) {
      for (let b = 0; b < QR_QUIET_ZONE; b++) {
        expect(modules[b][i] || modules[n - 1 - b][i] || modules[i][b] || modules[i][n - 1 - b]).toBe(false);
      }
    }
  });

  it("scans back to the join link", () => {
    for (const scale of [3, 8]) {
      const { data, size } = toImage(modules, scale);
      expect(jsQR(data, size, size)?.data).toBe(link);
    }
  });

  it("scans for a local address and every kind of code character too", () => {
    for (const text of [joinLink("http://localhost:3001", "ZZZZ99"), joinLink("https://example.test", "HJKMNP")]) {
      const { data, size } = toImage(qrModules(text), 4);
      expect(jsQR(data, size, size)?.data).toBe(text);
    }
  });

  it("draws exactly the dark squares, and nothing else, as one path", () => {
    const d = qrPath(modules);
    expect(d).toMatch(/^(M\d+ \d+h\d+v1h-\d+z)+$/);
    // Replay the path onto a grid and compare.
    const drawn = modules.map((row) => row.map(() => false));
    for (const [, x, y, w] of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
      for (let i = 0; i < Number(w); i++) drawn[Number(y)][Number(x) + i] = true;
    }
    expect(drawn).toEqual(modules);
    expect(qrPath([[false, false]])).toBe("");
  });
});
