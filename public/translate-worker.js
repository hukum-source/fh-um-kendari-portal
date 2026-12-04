// Run inference off the UI thread. Only the runtime and model files are fetched.
let model;
self.onmessage = async ({ data }) => {
  try {
    if (!model) {
      const { pipeline, env } =
        await import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/transformers.min.js");
      env.allowLocalModels = false;
      env.backends.onnx.wasm.numThreads = 1;
      model = await pipeline("translation", "Xenova/opus-mt-id-en", {
        dtype: "q8",
        device: "wasm",
      });
    }
    const parts = [];
    for (const segment of data.match(/[^.!?\n]+[.!?]*|[.!?]+|\n+/g) ?? [data]) {
      let rest = segment;
      while (rest.length > 350) {
        const split = rest.lastIndexOf(" ", 350);
        const end = split > 0 ? split : 350;
        parts.push(rest.slice(0, end));
        rest = rest.slice(end);
      }
      if (rest.trim()) parts.push(rest);
    }
    const result = [];
    for (const part of parts) {
      result.push(
        /\p{L}/u.test(part)
          ? (await model(part.trim(), { max_new_tokens: 512 }))[0]
              .translation_text
          : part,
      );
    }
    self.postMessage({ text: result.join(" ") });
  } catch {
    self.postMessage({ error: true });
  }
};
