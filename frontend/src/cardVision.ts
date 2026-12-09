import "@tensorflow/tfjs-backend-cpu";
import { ready, setBackend } from "@tensorflow/tfjs-core";
import { load, type MobileNet } from "@tensorflow-models/mobilenet";
import content from "./content.json";
import type { Card } from "./deviceApi";

type CardLabel = Pick<Card, "vi" | "en" | "category" | "kind">;

const foods: Record<string, string> = {
  banana: "banana", "granny smith": "apple", "french loaf": "bread",
};
const objects: Record<string, CardLabel> = {
  "water bottle": { vi: "Chai nước", en: "Water bottle", category: "food", kind: "noun" },
  "coffee mug": { vi: "Cốc", en: "Cup", category: "need", kind: "noun" },
  "soup bowl": { vi: "Bát", en: "Bowl", category: "food", kind: "noun" },
  spoon: { vi: "Thìa", en: "Spoon", category: "food", kind: "noun" },
  orange: { vi: "Quả cam", en: "Orange", category: "food", kind: "noun" },
  pineapple: { vi: "Quả dứa", en: "Pineapple", category: "food", kind: "noun" },
  strawberry: { vi: "Quả dâu tây", en: "Strawberry", category: "food", kind: "noun" },
  cucumber: { vi: "Dưa leo", en: "Cucumber", category: "food", kind: "noun" },
  backpack: { vi: "Ba lô", en: "Backpack", category: "activity", kind: "noun" },
  notebook: { vi: "Máy tính xách tay", en: "Laptop", category: "activity", kind: "noun" },
  "pencil box": { vi: "Hộp bút", en: "Pencil case", category: "activity", kind: "noun" },
  "soccer ball": { vi: "Quả bóng đá", en: "Soccer ball", category: "activity", kind: "noun" },
  "teddy bear": { vi: "Gấu bông", en: "Teddy bear", category: "activity", kind: "noun" },
  umbrella: { vi: "Ô", en: "Umbrella", category: "need", kind: "noun" },
  toothbrush: { vi: "Bàn chải đánh răng", en: "Toothbrush", category: "need", kind: "noun" },
};

let model: Promise<MobileNet> | undefined;

async function localModel() {
  await setBackend("cpu");
  await ready();
  return load({ version: 2, alpha: 1, modelUrl: `${import.meta.env.BASE_URL}vision/model.json`, inputRange: [-1, 1] });
}

export function cardImageModel(): Promise<MobileNet> {
  model ??= localModel().catch((reason) => { model = undefined; throw reason; });
  return model;
}

export async function suggestCardLabel(photo: string): Promise<CardLabel | undefined> {
  const image = new Image();
  image.src = photo;
  await image.decode();
  const predictions = await (await cardImageModel()).classify(image, 3);
  for (const { className, probability } of predictions) {
    if (probability < 0.25) break;
    for (const name of className.toLowerCase().split(/,\s*/)) {
      const cardId = foods[name];
      const card = cardId && (content.cards as Card[]).find(({ id }) => id === cardId);
      if (card) return { vi: card.vi, en: card.en, category: card.category, kind: card.kind };
      if (Object.prototype.hasOwnProperty.call(objects, name)) return objects[name];
    }
  }
  return undefined;
}
