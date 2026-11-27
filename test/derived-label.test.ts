import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadObject } from "../src/generate.ts";

const INDEX = new URL("../src/index.ts", import.meta.url).pathname;

const SOURCE = `import { ensure } from "${INDEX}";
/** 外への書き込み */
export type Write = {
  stage: "確認中" | "書き込み中" | "取りやめた" | "書き込んだ" | "失敗";
  approval: { by: string; at: string } | null;
};
export const initial: Write = { stage: "確認中", approval: null };
export const actors = { 人: { name: "alice" } };
/** 承認する */
export function approve(w: Write, by: { name: string }): Write {
  ensure(w.stage === "確認中", "確認中のときだけ");
  return { ...w, stage: "書き込み中", approval: { by: by.name, at: "2026-11-28" } };
}
/** 取りやめる */
export function cancel(w: Write): Write {
  ensure(w.stage === "確認中", "確認中のときだけ");
  return { ...w, stage: "取りやめた" };
}
/** 書き込めた */
export function succeed(w: Write): Write {
  ensure(w.stage === "書き込み中", "書き込み中のときだけ");
  return { ...w, stage: "書き込んだ" };
}
/** 書き込めなかった */
export function fail(w: Write): Write {
  ensure(w.stage === "書き込み中", "書き込み中のときだけ");
  return { ...w, stage: "失敗" };
}
const isAfterApproval = (w: Write) => w.stage === "書き込み中" || w.stage === "書き込んだ" || w.stage === "失敗";
export const invariants = {
  "書き込むのは、承認があるときだけ": (w: Write) => isAfterApproval(w) === (w.approval !== null),
};
`;

const load = async (source: string) => {
  const dir = mkdtempSync(join(tmpdir(), "live-spec-derived-"));
  const path = join(dir, "write.spec.ts");
  writeFileSync(path, source);
  return loadObject(path);
};

describe("ほかの項目で決まる項目", () => {
  it("ほかの項目の値で決まってしまう項目は、状態の名前に出さない", async () => {
    const { graph } = await load(SOURCE);

    expect(graph.states.map((s) => s.label).sort()).toEqual(["取りやめた", "失敗", "書き込み中", "書き込んだ", "確認中"].sort());
  });

  it("不変条件で読む項目は、どの操作の可否も変えなくても、使っていない項目に数えない", async () => {
    const { graph } = await load(SOURCE);

    expect((graph.omissions ?? []).map((h) => h.id)).not.toContain("unused-field:approval");
  });

  it("区別に要るオブジェクトの項目は、あり・なしで名前に出す", async () => {
    const source = SOURCE.replace('return { ...w, stage: "書き込み中", approval', 'return { ...w, stage: "確認中", approval').replace(
      'ensure(w.stage === "確認中", "確認中のときだけ");\n  return { ...w, stage: "確認中"',
      'ensure(w.stage === "確認中" && w.approval === null, "確認中のときだけ");\n  return { ...w, stage: "確認中"',
    );

    const { graph } = await load(source);

    expect(graph.states.map((s) => s.label)).toEqual(expect.arrayContaining(["確認中 · approval=なし", "確認中 · approval=あり"]));
  });
});
