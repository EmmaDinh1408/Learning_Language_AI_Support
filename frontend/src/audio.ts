const TARGET_SAMPLE_RATE = 16_000;

export function encodeMonoWav(chunks: Float32Array[], sourceSampleRate: number): Blob {
  const sourceLength = chunks.reduce((total, chunk) => total + chunk.length, 0);
  if (sourceLength === 0 || !Number.isFinite(sourceSampleRate) || sourceSampleRate <= 0) {
    throw new Error("No usable microphone audio was captured.");
  }

  const source = new Float32Array(sourceLength);
  let offset = 0;
  for (const chunk of chunks) {
    source.set(chunk, offset);
    offset += chunk.length;
  }

  const outputLength = Math.floor((source.length * TARGET_SAMPLE_RATE) / sourceSampleRate);
  const pcm = new ArrayBuffer(44 + outputLength * 2);
  const view = new DataView(pcm);
  const writeAscii = (position: number, value: string) => {
    for (let index = 0; index < value.length; index += 1) {
      view.setUint8(position + index, value.charCodeAt(index));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + outputLength * 2, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, TARGET_SAMPLE_RATE, true);
  view.setUint32(28, TARGET_SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, "data");
  view.setUint32(40, outputLength * 2, true);

  for (let index = 0; index < outputLength; index += 1) {
    const sourcePosition = (index * sourceSampleRate) / TARGET_SAMPLE_RATE;
    const leftIndex = Math.min(Math.floor(sourcePosition), source.length - 1);
    const rightIndex = Math.min(leftIndex + 1, source.length - 1);
    const fraction = sourcePosition - leftIndex;
    const sample = source[leftIndex] * (1 - fraction) + source[rightIndex] * fraction;
    const clipped = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + index * 2, clipped < 0 ? clipped * 0x8000 : clipped * 0x7fff, true);
  }

  return new Blob([pcm], { type: "audio/wav" });
}
