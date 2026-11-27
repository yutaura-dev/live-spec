import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadObject } from "../src/generate.ts";

const INDEX = new URL("../src/index.ts", import.meta.url).pathname;

const SOURCE = `import { ensure } from "${INDEX}";
type Field = "title" | "due" | "note";
const COUNTED: ReadonlyArray<Field> = ["title", "due"];
const CHANGER = { user: "本人", bot: "ボット", admin: "管理者" } as const;
type Actor = { kind: "user" | "bot" | "admin" };
/** タスクの変更 */
export type TaskChange = { status: "未読" | "既読"; field: Field; by: "本人" | "ボット" | "管理者" };
export const actors = { 本人: { kind: "user" }, ボット: { kind: "bot" }, 管理者: { kind: "admin" } } satisfies Record<string, Actor>;
export const inputs = { initial: { 題名: ["title"], 期限: ["due"] } };
/** 変更を記録する */
export function initial(actor: Actor, field: Field): TaskChange {
  ensure(COUNTED.includes(field), "数える項目だけ");
  return { status: actor.kind === "user" ? "既読" : "未読", field, by: CHANGER[actor.kind] };
}
/** 読む */
export function read(c: TaskChange): TaskChange {
  ensure(c.status === "未読", "未読のときだけ");
  return { ...c, status: "既読" };
}
`;

describe("作る操作が入力を写すだけのデータの項目", () => {
  it("値の一覧を持つ型でも、どの条件でも読まないなら、状態の見分けに使わない", async () => {
    const dir = mkdtempSync(join(tmpdir(), "live-spec-factory-data-"));
    const path = join(dir, "task-change.spec.ts");
    writeFileSync(path, SOURCE);

    const { graph } = await loadObject(path);

    expect(graph.states.map((s) => s.label).sort()).toEqual(["既読", "未読"]);
    expect((graph.omissions ?? []).filter((h) => h.kind === "equivalent-states")).toEqual([]);
  });

  it("操作をほかのファイルに書いていて読む項目を確かめられないときは、値の一覧を持つ項目を見分けに残す", async () => {
    const dir = mkdtempSync(join(tmpdir(), "live-spec-factory-data-"));
    const path = join(dir, "task-change.spec.ts");
    writeFileSync(
      join(dir, "ops.ts"),
      `import { ensure } from "${INDEX}";
export function read(c: { status: string; field: string }) {
  ensure(c.status === "未読" && c.field === "title", "題名の未読のときだけ");
  return { ...c, status: "既読" };
}
`,
    );
    const [head] = SOURCE.split("/** 読む */");
    writeFileSync(path, `${head}export { read } from "./ops.ts";\n`);

    const { graph } = await loadObject(path);

    expect(graph.states.length).toBeGreaterThan(2);
  });
});
