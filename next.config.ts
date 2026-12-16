import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  serverExternalPackages: ["onnxruntime-node", "@huggingface/tokenizers"],
  outputFileTracingExcludes: {
    "/api/semantic": [
      "./work/models/*.gz",
      "./work/models/*quantized.onnx",
      "./work/models/mini.*",
      "./work/models/tiny.*",
      "./work/models/tokenizer.json",
      "./node_modules/onnxruntime-node/bin/napi-v6/{darwin,win32}/**",
      "./node_modules/onnxruntime-node/bin/napi-v6/linux/arm64/**",
    ],
    "/api/brief": [
      "./work/models/*.gz",
      "./work/models/mini.*",
      "./work/models/cross.*",
      "./work/models/bge.*",
      "./work/models/tiny.*",
      "./work/models/index.enc",
      "./node_modules/onnxruntime-node/bin/napi-v6/{darwin,win32}/**",
      "./node_modules/onnxruntime-node/bin/napi-v6/linux/arm64/**",
    ],
  },
  partialPrefetching: true,
  // Data files are server-only: traced into the data route, never served from /public.
  outputFileTracingIncludes: {
    "/api/semantic": [
      "./work/models/cross.json",
      "./work/models/cross.onnx",
      "./work/models/bge.onnx",
      "./work/models/index.enc",
      "./node_modules/onnxruntime-node/bin/napi-v6/linux/x64/*",
    ],
    "/api/brief": [
      "./work/models/*quantized.onnx",
      "./work/models/tokenizer.json",
      "./data-enc/deals.json.enc",
      "./data-enc/meta.json.enc",
      "./node_modules/onnxruntime-node/bin/napi-v6/linux/x64/*",
    ],
    "/api/data/*": [
      "./data/**/*.json",
      "./data-enc/**/*.enc",
      "./research/form-d.json.gz",
      "./research/issuers.json.gz",
    ],
  },
};

export default nextConfig;
