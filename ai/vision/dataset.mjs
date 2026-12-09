import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const labels = [
  ["apple", "Táo", "Apple", "1f34e"], ["banana", "Chuối", "Banana", "1f34c"],
  ["rice", "Cơm", "Rice", "1f35a"], ["milk", "Sữa", "Milk", "1f95b"],
  ["water", "Nước", "Water", "1f4a7"], ["bread", "Bánh mì", "Bread", "1f35e"],
  ["spoon", "Thìa", "Spoon", "1f944"], ["bowl", "Bát", "Bowl", "1f963"],
  ["shirt", "Áo", "Shirt", "1f455"], ["shoe", "Giày", "Shoe", "1f45f"],
  ["backpack", "Cặp sách", "Backpack", "1f392"], ["book", "Sách", "Book", "1f4d5"],
  ["ball", "Bóng đá", "Soccer ball", "26bd"], ["car", "Xe ô tô", "Car", "1f697"],
  ["teddy", "Gấu bông", "Teddy bear", "1f9f8"], ["toothbrush", "Bàn chải đánh răng", "Toothbrush", "1faa5"],
];
const other = [
  ["cat", "", "", "1f431"], ["umbrella", "", "", "2602"], ["tree", "", "", "1f333"],
  ["chair", "", "", "1fa91"], ["bus", "", "", "1f68c"], ["flower", "", "", "1f33b"],
  ["clock", "", "", "23f0"], ["cup", "", "", "2615"],
];
const sources = [
  { name: "Fluent Emoji", split: "train", license: "MIT", repo: "microsoft/fluentui-emoji",
    commit: "1ffb34c752ecf5d402f04cfb4b392c77f57c54bc", path: (_code, id) => {
      const names = { apple: "Red apple", banana: "Banana", rice: "Cooked rice", milk: "Glass of milk",
        water: "Droplet", bread: "Bread", spoon: "Spoon", bowl: "Bowl with spoon", shirt: "T-shirt",
        shoe: "Running shoe", backpack: "Backpack", book: "Closed book", ball: "Soccer ball",
        car: "Automobile", teddy: "Teddy bear", toothbrush: "Toothbrush" };
      const name = names[id];
      return "assets/" + encodeURIComponent(name) + "/Color/" + name.toLowerCase().replaceAll(" ", "_") + "_color.svg";
    } },
  { name: "Twemoji", split: "validation", license: "CC-BY-4.0", repo: "jdecked/twemoji",
    commit: "b6b55fef1e8636b540a6d016a4729ca8cdf2e60b", path: (code) => "assets/svg/" + code + ".svg" },
  { name: "OpenMoji", split: "test", license: "CC-BY-SA-4.0", repo: "hfg-gmuend/openmoji",
    commit: "d638d9896acc2c850af92ad85ffeaab9d3f8c398", path: (code) => "color/svg/" + code.toUpperCase() + ".svg" },
];
export const datasetDir = "backend/models/eve-vision-3.7";
const rows = sources.flatMap(({ name, split, license, repo, commit, path }) =>
  (split === "train" ? labels : [...labels, ...other]).map(([id, vi, , code]) => ({
    file: split + "-" + id + ".svg", label: vi ? id : null, split, source: name, license,
    url: "https://raw.githubusercontent.com/" + repo + "/" + commit + "/" + path(code, id),
  })));

await mkdir(datasetDir, { recursive: true });
for (let start = 0; start < rows.length; start += 6) {
  await Promise.all(rows.slice(start, start + 6).map(async (row) => {
    const path = join(datasetDir, row.file);
    const bytes = await readFile(path).catch(async () => {
      const response = await fetch(row.url, { signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw new Error(row.url + ": HTTP " + response.status);
      const data = Buffer.from(await response.arrayBuffer());
      if (data.length > 600_000 || !/<svg[\s>]/i.test(data.toString())) throw new Error("Invalid SVG: " + row.url);
      await writeFile(path, data);
      return data;
    });
    row.sha256 = createHash("sha256").update(bytes).digest("hex");
  }));
}
if (new Set(rows.map(({ sha256 }) => sha256)).size !== rows.length) throw new Error("Duplicate source image across splits.");
await writeFile(join(datasetDir, "manifest.json"), JSON.stringify(rows));
const fields = ["file", "label", "split", "source", "license", "url", "sha256"];
await writeFile("ai/vision/dataset_manifest.csv", [
  fields.join(","), ...rows.map((row) => fields.map((field) => row[field] ?? "").join(",")),
].join("\n") + "\n");
await writeFile("ai/vision/labels.json", JSON.stringify(labels.map(([id, vi, en]) => ({ id, vi, en })), null, 2) + "\n");
