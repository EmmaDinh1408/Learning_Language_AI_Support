import { readFileSync } from "node:fs";
import piper from "piper-phonemize";

const text = readFileSync(0, "utf8");
const sentences = piper.phonemizeToString(text, process.argv[2]);
if (!sentences?.length) throw new Error("Piper returned no phonemes.");
process.stdout.write(JSON.stringify(sentences));
